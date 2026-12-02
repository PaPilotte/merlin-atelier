import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { watch, type FSWatcher } from 'chokidar';
import { config, dossiers, dansRacine, aujourdhui } from './config.ts';
import { emettre } from './bus.ts';
import { db } from './db.ts';
import { commiter } from './git.ts';
import {
  analyserAccueil,
  analyserNotion,
  analyserSeance,
  anomalies,
  construireGraphe,
  resoudreur
} from './grimoire-parse.ts';
import type { Notion, ResumeGrimoire, SectionAccueil, Seance } from '#lib/shared/types.ts';

interface Etat {
  racine: string;
  notions: Notion[];
  seances: Seance[];
  accueil: SectionAccueil[];
  charge: number;
}

const g = globalThis as unknown as {
  __grimoire?: Etat | null;
  __grimoireWatch?: FSWatcher;
  __grimoireWatchRacine?: string;
  __grimoireIdx?: NodeJS.Timeout;
};

function lireDossier<T>(dir: string, f: (slug: string, rel: string, src: string, mtime: number) => T): T[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.md') && !n.startsWith('_') && !n.startsWith('.'))
    .map((n) => {
      const abs = path.join(dir, n);
      const st = fs.statSync(abs);
      return f(n.slice(0, -3), path.relative(config.grimoire, abs), fs.readFileSync(abs, 'utf8'), st.mtimeMs);
    });
}

export function etat(): Etat {
  surveiller();
  if (g.__grimoire && g.__grimoire.racine === config.grimoire) return g.__grimoire;
  const notions = lireDossier(dossiers.notions, analyserNotion).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  const seances = lireDossier(dossiers.seances, analyserSeance).sort((a, b) => (b.date + b.slug).localeCompare(a.date + a.slug));
  const accueilAbs = path.join(config.grimoire, 'ACCUEIL.md');
  const accueil = fs.existsSync(accueilAbs) ? analyserAccueil(fs.readFileSync(accueilAbs, 'utf8')) : [];
  const e = { racine: config.grimoire, notions, seances, accueil, charge: Date.now() };
  // Pas de cache tant que le dossier n'existe pas (ni surveillance) : on relira au prochain appel.
  if (g.__grimoireWatch) g.__grimoire = e;
  return e;
}

function invalider(rel: string) {
  g.__grimoire = null;
  emettre({ type: 'grimoire', chemin: rel });
  clearTimeout(g.__grimoireIdx);
  g.__grimoireIdx = setTimeout(indexer, 400);
}

function surveiller() {
  if (g.__grimoireWatch && g.__grimoireWatchRacine === config.grimoire) return;
  if (!fs.existsSync(config.grimoire)) return;
  void g.__grimoireWatch?.close();
  g.__grimoireWatchRacine = config.grimoire;
  g.__grimoire = null;
  g.__grimoireWatch = watch(config.grimoire, {
    ignoreInitial: true,
    ignored: (p) => /(^|[/\\])(\.git|node_modules)([/\\]|$)/.test(p) || /\.(tmp|swp)$|~$/.test(p),
    awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 }
  });
  g.__grimoireWatch.on('all', (_e, p) => invalider(path.relative(config.grimoire, p)));
  setTimeout(indexer, 50);
}

// ─── Recherche plein texte ────────────────────────────────────────────────
export function indexer() {
  const e = etat();
  const d = db();
  const ins = d.prepare('INSERT INTO recherche (genre, ref, titre, contenu) VALUES (?, ?, ?, ?)');
  d.transaction(() => {
    d.prepare("DELETE FROM recherche WHERE genre IN ('notion','seance','fichier')").run();
    for (const n of e.notions) ins.run('notion', n.slug, n.titre, n.corps);
    for (const s of e.seances) ins.run('seance', s.slug, `${s.date} · ${s.sujet}`, s.corps);
    for (const f of ['ACCUEIL.md', 'apprenti.md', 'ajustements.md']) {
      const abs = path.join(config.grimoire, f);
      if (fs.existsSync(abs)) ins.run('fichier', f, f.replace('.md', ''), fs.readFileSync(abs, 'utf8'));
    }
  })();
}

// ─── Lecture ──────────────────────────────────────────────────────────────
export function notion(slug: string) {
  return etat().notions.find((n) => n.slug === slug) ?? null;
}

export function voisinage(slug: string) {
  const e = etat();
  const res = resoudreur(e.notions.map((n) => n.slug));
  const n = notion(slug);
  // rétroliens : tout ce qui mentionne cette notion, quelle que soit la section
  const retro = e.notions
    .filter((x) => x.slug !== slug && (x.decouleDe.flat().some((l) => res(l).slug === slug) || x.meneA.some((l) => res(l).slug === slug)))
    .map((x) => ({ slug: x.slug, titre: x.titre, forge: x.forge }));
  const seances = e.seances.filter((s) => s.notions.some((l) => res(l).slug === slug) || s.slug === n?.seance);
  const titre = (l: string) => {
    const r = res(l);
    const x = e.notions.find((y) => y.slug === r.slug);
    return { slug: r.slug, lien: l, existe: r.existe, titre: x?.titre ?? l, forge: x?.forge ?? '' };
  };
  return {
    decouleDe: (n?.decouleDe ?? []).map((g) => g.map(titre)),
    meneA: (n?.meneA ?? []).map(titre),
    retro,
    seances: seances.map((s) => ({ slug: s.slug, date: s.date, sujet: s.sujet, type: s.type }))
  };
}

/** Tous les prérequis (récursifs) et tous les descendants d'une notion : « que dois-je savoir avant ? » */
export function lignee(slug: string) {
  const { noeuds, aretes } = graphe();
  const vers = new Map<string, string[]>();
  const depuis = new Map<string, string[]>();
  for (const a of aretes) {
    (vers.get(a.cible) ?? vers.set(a.cible, []).get(a.cible)!).push(a.source);
    (depuis.get(a.source) ?? depuis.set(a.source, []).get(a.source)!).push(a.cible);
  }
  const parcourir = (m: Map<string, string[]>) => {
    const vu = new Set<string>();
    const pile = [slug];
    while (pile.length) for (const x of m.get(pile.pop()!) ?? []) if (!vu.has(x)) { vu.add(x); pile.push(x); }
    return [...vu].filter((x) => !x.startsWith('⊕'));
  };
  const info = new Map(noeuds.map((n) => [n.id, n]));
  const decrire = (ids: string[]) => ids.map((id) => info.get(id)!).filter(Boolean);
  return { ancetres: decrire(parcourir(vers)), descendants: decrire(parcourir(depuis)) };
}

export function graphe() {
  return construireGraphe(etat().notions, aujourdhui());
}

export function resume(): ResumeGrimoire {
  const e = etat();
  const auj = aujourdhui();
  const parEtat: Record<string, number> = { neuve: 0, fragile: 0, solide: 0, maîtrisée: 0 };
  const parCoursMap = new Map<string, Record<string, number>>();
  for (const n of e.notions) {
    parEtat[n.forge] = (parEtat[n.forge] ?? 0) + 1;
    const c = n.cours || 'Sans cours';
    const m = parCoursMap.get(c) ?? {};
    m[n.forge] = (m[n.forge] ?? 0) + 1;
    parCoursMap.set(c, m);
  }
  const dues = e.notions
    .filter((n) => n.prochaineForge && n.prochaineForge <= auj)
    .sort((a, b) => a.prochaineForge.localeCompare(b.prochaineForge));
  const cal = new Map<string, number>();
  for (const n of e.notions) if (n.prochaineForge > auj) cal.set(n.prochaineForge, (cal.get(n.prochaineForge) ?? 0) + 1);
  const pieges = e.notions
    .flatMap((n) => n.pieges.map((p) => ({ ...p, slug: n.slug, titre: n.titre })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);
  return {
    aujourdhui: auj,
    total: e.notions.length,
    parEtat,
    dues,
    enRetard: dues.filter((n) => n.prochaineForge < auj).length,
    parCours: [...parCoursMap].map(([cours, parEtat]) => ({ cours, parEtat, total: Object.values(parEtat).reduce((a, b) => a + b, 0) })),
    calendrier: [...cal].map(([date, n]) => ({ date, n })).sort((a, b) => a.date.localeCompare(b.date)),
    piegesRecents: pieges,
    seancesRecentes: e.seances.slice(0, 6),
    anomalies: anomalies(e.notions, e.seances, e.accueil, auj)
  };
}

// ─── Fichiers bruts (édition) ─────────────────────────────────────────────
export const FICHIERS_RACINE = ['ACCUEIL.md', 'apprenti.md', 'ajustements.md'];

export function relatifValide(rel: string): string {
  const propre = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!propre.endsWith('.md')) throw new Error('Seuls les fichiers .md du grimoire sont éditables ici');
  if (propre.split('/').some((p) => p.startsWith('.'))) throw new Error('Chemin interdit');
  dansRacine(config.grimoire, propre);
  return propre;
}

export async function lireFichier(rel: string) {
  const abs = dansRacine(config.grimoire, relatifValide(rel));
  const [contenu, st] = await Promise.all([fsp.readFile(abs, 'utf8'), fsp.stat(abs)]);
  return { contenu, modifie: st.mtimeMs };
}

export class ConflitEcriture extends Error {}

/**
 * Écriture atomique (fichier temporaire + rename) pour que Merlin ne lise jamais un fichier à moitié écrit.
 * `base` = mtime connu du client : si le fichier a changé entre-temps (Merlin a écrit), on refuse.
 */
export async function ecrireFichier(rel: string, contenu: string, base: number | null, message: string) {
  const propre = relatifValide(rel);
  const abs = dansRacine(config.grimoire, propre);
  if (base != null && fs.existsSync(abs)) {
    const st = await fsp.stat(abs);
    if (Math.abs(st.mtimeMs - base) > 1) throw new ConflitEcriture('Le fichier a été modifié entre-temps (probablement par Merlin).');
  }
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, contenu.endsWith('\n') ? contenu : contenu + '\n', 'utf8');
  await fsp.rename(tmp, abs);
  invalider(propre);
  await commiter(propre, message);
  return (await fsp.stat(abs)).mtimeMs;
}
