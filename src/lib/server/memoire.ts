// Fichiers du profil Hermes de Merlin : SOUL.md, mémoire (MEMORY.md / USER.md), skills.
// Liste blanche stricte : jamais .env, config.yaml, jetons Google, ni base d'état.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { config, dansRacine } from './config.ts';

export interface FichierProfil {
  rel: string;
  nom: string;
  genre: 'ame' | 'memoire' | 'skill';
  taille: number;
  limite: number | null; // limite de caractères Hermes (mémoire)
  modifie: number;
}

export interface Skill {
  rel: string;
  dossier: string;
  nom: string;
  description: string;
  version: string;
  tags: string[];
  lies: string[];
  corps: string;
  modifie: number;
  merlin: boolean;
}

const LIMITES: Record<string, number> = { 'MEMORY.md': 2200, 'USER.md': 1375 };

function autorise(rel: string): boolean {
  const r = rel.replace(/\\/g, '/');
  if (r.split('/').some((p) => p.startsWith('.') || p === '..')) return false;
  if (r === 'SOUL.md') return true;
  if (/^memories\/[^/]+\.md$/.test(r)) return true;
  if (/^skills\/.+\.md$/.test(r)) return true;
  return false;
}

export function cheminProfil(rel: string): string {
  if (!autorise(rel)) throw new Error('Fichier du profil non autorisé');
  return dansRacine(config.hermesHome, rel);
}

function parcourir(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) parcourir(abs, out);
    else if (e.name === 'SKILL.md') out.push(abs);
  }
  return out;
}

export function fichiersMemoire(): FichierProfil[] {
  const out: FichierProfil[] = [];
  const ajouter = (rel: string, genre: FichierProfil['genre']) => {
    const abs = path.join(config.hermesHome, rel);
    if (!fs.existsSync(abs)) return;
    const st = fs.statSync(abs);
    const nom = path.basename(rel);
    out.push({ rel, nom, genre, taille: fs.readFileSync(abs, 'utf8').length, limite: LIMITES[nom] ?? null, modifie: st.mtimeMs });
  };
  ajouter('SOUL.md', 'ame');
  const mem = path.join(config.hermesHome, 'memories');
  if (fs.existsSync(mem)) for (const f of fs.readdirSync(mem).filter((f) => f.endsWith('.md'))) ajouter(`memories/${f}`, 'memoire');
  return out;
}

export function skills(): Skill[] {
  const racine = path.join(config.hermesHome, 'skills');
  return parcourir(racine)
    .map((abs) => {
      const src = fs.readFileSync(abs, 'utf8');
      let data: Record<string, unknown> = {};
      let corps = src;
      try {
        const m = matter(src);
        data = m.data;
        corps = m.content;
      } catch {
        /* frontmatter illisible */
      }
      const meta = ((data.metadata as Record<string, unknown>)?.hermes ?? {}) as Record<string, unknown>;
      const rel = path.relative(config.hermesHome, abs).replace(/\\/g, '/');
      const nom = String(data.name ?? path.basename(path.dirname(abs)));
      return {
        rel,
        dossier: path.relative(racine, path.dirname(abs)),
        nom,
        description: String(data.description ?? ''),
        version: String(data.version ?? ''),
        tags: (meta.tags as string[]) ?? [],
        lies: (meta.related_skills as string[]) ?? [],
        corps: corps.trim(),
        modifie: fs.statSync(abs).mtimeMs,
        merlin: nom.startsWith('merlin')
      };
    })
    .sort((a, b) => Number(b.merlin) - Number(a.merlin) || a.nom.localeCompare(b.nom));
}

export async function lireProfil(rel: string) {
  const abs = cheminProfil(rel);
  const [contenu, st] = await Promise.all([fsp.readFile(abs, 'utf8'), fsp.stat(abs)]);
  return { contenu, modifie: st.mtimeMs, limite: LIMITES[path.basename(rel)] ?? null };
}

/** Écrit un fichier du profil en gardant une copie de l'ancienne version dans les données de l'Atelier. */
export async function ecrireProfil(rel: string, contenu: string, base: number | null) {
  const abs = cheminProfil(rel);
  if (fs.existsSync(abs)) {
    const st = await fsp.stat(abs);
    if (base != null && Math.abs(st.mtimeMs - base) > 1) throw new Error('CONFLIT');
    const sauvegarde = path.join(config.data, 'versions-profil', rel.replace(/\//g, '__') + '.' + Date.now());
    await fsp.mkdir(path.dirname(sauvegarde), { recursive: true });
    await fsp.copyFile(abs, sauvegarde);
  }
  const tmp = `${abs}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, contenu, 'utf8');
  await fsp.rename(tmp, abs);
  return (await fsp.stat(abs)).mtimeMs;
}

/** Entrées de mémoire Hermes : séparées par « § » sur sa propre ligne. */
export function entreesMemoire(contenu: string): string[] {
  return contenu
    .split(/^\s*§\s*$/m)
    .map((s) => s.trim())
    .filter(Boolean);
}
