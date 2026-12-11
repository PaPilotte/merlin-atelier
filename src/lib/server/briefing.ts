// Briefings audio : Merlin écrit un texte parlé dans ~/grimoire/briefings/<jour>-<moment>.md ;
// l'Atelier en fait un mp3 avec la voix de Pat (serveur vocal local) et le garde en cache, une copie par voix.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.ts';
import { lireEnTete } from './grimoire-parse.ts';
import { voixChoisie, voixDisponible } from './voix.ts';
import type { Briefing } from '#lib/shared/types.ts';

const dossierTextes = () => path.join(config.grimoire, 'briefings');
const dossierAudio = () => path.join(config.data, 'briefings');
const SLUG = /^[\w.-]{1,80}$/;
const VOIX = /^[\w.-]{1,64}$/;

export const slugValide = (s: string) => SLUG.test(s) && !s.includes('..');
export const voixValide = (v: string) => VOIX.test(v);

/** Lexique : « mot = comment le dire », un par ligne, dans ~/grimoire/briefings/prononciation.txt (Pat peut le corriger). */
function lexique(): [RegExp, string][] {
  const f = path.join(dossierTextes(), 'prononciation.txt');
  if (!fs.existsSync(f)) return [];
  const out: [RegExp, string][] = [];
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = /^\s*([^#=][^=]*?)\s*=\s*(.+?)\s*$/.exec(l);
    if (m) out.push([new RegExp(`(?<![\\p{L}\\p{N}])${m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), m[2]]);
  }
  return out;
}

/** Ce qui est réellement dit : Markdown retiré, prononciations appliquées. */
export function texteParle(texte: string): string {
  let t = texte
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>~]+/g, '');
  for (const [re, dire] of lexique()) t = t.replace(re, dire);
  return t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function listerBriefings(): Briefing[] {
  const d = dossierTextes();
  if (!fs.existsSync(d)) return [];
  const out: Briefing[] = [];
  for (const f of fs.readdirSync(d)) {
    if (!f.endsWith('.md') || f.startsWith('_') || f.startsWith('.')) continue;
    const abs = path.join(d, f);
    const { data, contenu } = lireEnTete(fs.readFileSync(abs, 'utf8'));
    const slug = f.slice(0, -3);
    const texte = contenu.trim();
    if (!texte) continue;
    out.push({
      slug,
      date: String(data.date instanceof Date ? data.date.toISOString().slice(0, 10) : (data.date ?? /(\d{4}-\d{2}-\d{2})/.exec(slug)?.[1] ?? '')).slice(0, 10),
      moment: String(data.moment ?? (slug.endsWith('soir') ? 'soir' : 'matin')),
      titre: String(data.titre ?? slug),
      essai: data.essai === true || data.essai === 'true' || slug.startsWith('essai'),
      sources: String(data.sources ?? ''),
      texte,
      mots: texte.split(/\s+/).length,
      modifie: fs.statSync(abs).mtimeMs
    });
  }
  // les vrais briefings d'abord (le plus récent en tête), puis les essais
  return out.sort((a, b) => Number(a.essai) - Number(b.essai) || (b.date + b.moment).localeCompare(a.date + a.moment));
}

const fichierAudio = (slug: string, voix: string) => path.join(dossierAudio(), `${slug}.${voix}.mp3`);

export function audioPret(slug: string, voix: string): { chemin: string; taille: number } | null {
  const b = listerBriefings().find((x) => x.slug === slug);
  const f = fichierAudio(slug, voix);
  if (!b || !fs.existsSync(f)) return null;
  const st = fs.statSync(f);
  if (st.mtimeMs < b.modifie) return null; // le texte a changé depuis
  return { chemin: f, taille: st.size };
}

const enCours = new Map<string, Promise<void>>();

/** Synthétise (une seule fois à la fois par briefing et voix). Dure ≈ 1 s de calcul par 4 s d'audio. */
export function preparerAudio(slug: string, voix = ''): Promise<void> {
  const v = voix || voixChoisie() || 'javert';
  const cle = `${slug}.${v}`;
  const deja = enCours.get(cle);
  if (deja) return deja;
  const p = (async () => {
    if (!voixDisponible()) throw new Error('Serveur vocal non configuré (VOIX_URL)');
    const b = listerBriefings().find((x) => x.slug === slug);
    if (!b) throw new Error('Briefing introuvable');
    if (audioPret(slug, v)) return;
    const r = await fetch(`${config.voixUrl}/v1/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: texteParle(b.texte), voice: v, response_format: 'mp3' }),
      signal: AbortSignal.timeout(6 * 60_000)
    });
    if (!r.ok) throw new Error(`Serveur vocal : ${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000) throw new Error('Audio vide');
    await fsp.mkdir(dossierAudio(), { recursive: true });
    const tmp = `${fichierAudio(slug, v)}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, buf);
    await fsp.rename(tmp, fichierAudio(slug, v));
  })().finally(() => enCours.delete(cle));
  enCours.set(cle, p);
  return p;
}

export const enPreparation = (slug: string, voix: string) => enCours.has(`${slug}.${voix || voixChoisie() || 'javert'}`);
