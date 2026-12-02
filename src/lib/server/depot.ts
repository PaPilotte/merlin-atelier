// Le dépôt : photos de notes, PDF de cours, code. Stocké dans ~/grimoire/depot/AAAA-MM/
// pour que Merlin (et Obsidian) y accèdent directement, avec le texte extrait à côté.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { config, dossiers, aujourdhui } from './config.ts';
import { db } from './db.ts';
import { emettre } from './bus.ts';
import type { Depot } from '#lib/shared/types.ts';

const EXT_CODE = new Set([
  'py', 'c', 'h', 'cpp', 'hpp', 'cc', 'java', 'js', 'ts', 'rs', 'go', 'vhd', 'vhdl', 'v', 'sv', 'asm', 's',
  'm', 'r', 'jl', 'sh', 'sql', 'html', 'css', 'json', 'yaml', 'yml', 'toml', 'ipynb', 'kicad_sch', 'kicad_pcb', 'cs'
]);
const EXT_TEXTE = new Set(['md', 'txt', 'csv', 'tex', 'log']);
const EXT_IMAGE = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'avif', 'bmp']);

function genre(nom: string, mime: string): Depot['genre'] {
  const ext = path.extname(nom).slice(1).toLowerCase();
  if (mime.startsWith('image/') || EXT_IMAGE.has(ext)) return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (EXT_CODE.has(ext)) return 'code';
  if (EXT_TEXTE.has(ext) || mime.startsWith('text/')) return 'texte';
  return 'autre';
}

function nomSur(nom: string): string {
  const base = path.basename(nom).normalize('NFC');
  const ext = path.extname(base).toLowerCase().replace(/[^.a-z0-9_]/g, '');
  const tronc = base
    .slice(0, base.length - path.extname(base).length)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return (tronc || 'fichier') + ext;
}

function ligne(r: Record<string, unknown>): Depot {
  return {
    id: r.id as string,
    nom: r.nom as string,
    type: r.type as string,
    genre: r.genre as Depot['genre'],
    taille: r.taille as number,
    chemin: r.chemin as string,
    cheminTexte: (r.chemin_texte as string) ?? null,
    extrait: r.extrait as string,
    pages: (r.pages as number) ?? null,
    note: r.note as string,
    cree: r.cree as string,
    lu: r.lu as number
  };
}

/** Garde les binaires du dépôt hors de l'historique git du grimoire (une seule fois). */
function ignorerDansGit() {
  const gi = path.join(config.grimoire, '.gitignore');
  if (!fs.existsSync(path.join(config.grimoire, '.git'))) return;
  const actuel = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  if (!/^depot\/?$/m.test(actuel)) fs.appendFileSync(gi, `${actuel && !actuel.endsWith('\n') ? '\n' : ''}depot/\n`);
}

export async function deposer(fichier: File, note = ''): Promise<Depot> {
  if (fichier.size > config.uploadMax) throw new Error(`Fichier trop gros (max ${Math.round(config.uploadMax / 1048576)} Mo)`);
  const id = crypto.randomBytes(5).toString('hex');
  const mois = aujourdhui().slice(0, 7);
  const dir = path.join(dossiers.depot, mois);
  await fsp.mkdir(dir, { recursive: true });
  ignorerDansGit();
  const g = genre(fichier.name, fichier.type);
  const nom = `${aujourdhui()}-${id}-${nomSur(fichier.name)}`;
  let abs = path.join(dir, nom);
  let buf: Buffer = Buffer.from(await fichier.arrayBuffer());
  let type = fichier.type || 'application/octet-stream';

  if (g === 'image') {
    // Photos de téléphone : on applique l'orientation EXIF et on convertit HEIC/BMP en JPEG lisible partout.
    try {
      const img = sharp(buf, { failOn: 'none' }).rotate();
      const meta = await img.metadata();
      if (!['jpeg', 'png', 'webp', 'gif'].includes(meta.format ?? '')) {
        buf = await img.jpeg({ quality: 90 }).toBuffer();
        abs = abs.replace(/\.[^.]+$/, '') + '.jpg';
        type = 'image/jpeg';
      } else if (meta.orientation && meta.orientation > 1) {
        buf = await img.toBuffer();
      }
    } catch {
      /* image illisible par sharp : on garde l'original */
    }
  }
  await fsp.writeFile(abs, buf);

  let cheminTexte: string | null = null;
  let texte = '';
  let pages: number | null = null;
  if (g === 'pdf') {
    try {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      const r = await extractText(pdf, { mergePages: false });
      pages = r.totalPages;
      texte = (r.text as string[]).map((t, i) => `\n\n──── page ${i + 1} ────\n\n${t}`).join('').trim();
      cheminTexte = abs.replace(/\.pdf$/i, '') + '.txt';
      await fsp.writeFile(cheminTexte, texte, 'utf8');
    } catch (e) {
      texte = `(Extraction du texte impossible : ${(e as Error).message}. PDF scanné ? Merlin peut le lire page par page en image.)`;
    }
  } else if (g === 'code' || g === 'texte') {
    texte = buf.toString('utf8');
    cheminTexte = abs;
  }

  const d: Depot = {
    id,
    nom: fichier.name,
    type,
    genre: g,
    taille: buf.length,
    chemin: abs,
    cheminTexte,
    extrait: texte.slice(0, 600),
    pages,
    note,
    cree: new Date().toISOString(),
    lu: 0
  };
  db()
    .prepare(
      `INSERT INTO depots (id, nom, type, genre, taille, chemin, chemin_texte, extrait, pages, note, cree, lu)
       VALUES (@id, @nom, @type, @genre, @taille, @chemin, @cheminTexte, @extrait, @pages, @note, @cree, 0)`
    )
    .run(d);
  if (texte) db().prepare('INSERT INTO recherche (genre, ref, titre, contenu) VALUES (?, ?, ?, ?)').run('depot', id, fichier.name, texte.slice(0, 200_000));
  emettre({ type: 'depot', id });
  return d;
}

export function listerDepots(limite = 200): Depot[] {
  return (db().prepare('SELECT * FROM depots ORDER BY cree DESC LIMIT ?').all(limite) as Record<string, unknown>[]).map(ligne);
}

export function depot(id: string): Depot | null {
  const r = db().prepare('SELECT * FROM depots WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return r ? ligne(r) : null;
}

export function marquerLu(id: string) {
  db().prepare('UPDATE depots SET lu = 1 WHERE id = ?').run(id);
}

export function annoter(id: string, note: string) {
  db().prepare('UPDATE depots SET note = ? WHERE id = ?').run(note, id);
}

export async function supprimerDepot(id: string) {
  const d = depot(id);
  if (!d) return;
  for (const p of [d.chemin, d.cheminTexte]) if (p && p.startsWith(dossiers.depot) && fs.existsSync(p)) await fsp.unlink(p);
  db().prepare('DELETE FROM depots WHERE id = ?').run(id);
  db().prepare("DELETE FROM recherche WHERE genre = 'depot' AND ref = ?").run(id);
}

/** Image réduite (≤ 1600 px, JPEG) en data: URL, pour l'envoyer au modèle sans exploser le contexte. */
export async function imagePourModele(id: string): Promise<string | null> {
  const d = depot(id);
  if (!d || d.genre !== 'image' || !d.chemin.startsWith(dossiers.depot)) return null;
  const buf = await sharp(d.chemin, { failOn: 'none' })
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

export async function miniature(id: string, largeur = 480): Promise<Buffer | null> {
  const d = depot(id);
  if (!d || d.genre !== 'image' || !d.chemin.startsWith(dossiers.depot)) return null;
  return sharp(d.chemin, { failOn: 'none' }).rotate().resize({ width: largeur, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
}
