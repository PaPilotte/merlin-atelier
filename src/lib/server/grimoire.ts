import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import matter from 'gray-matter';
import { watch, type FSWatcher } from 'chokidar';
import { config, dossiers, dansRacine, aujourdhui } from './config.ts';
import { emettre } from './bus.ts';
import { db } from './db.ts';
import { commiter, fichiersNonCommites } from './git.ts';
import {
  analyserAccueil,
  analyserNotion,
  analyserSeance,
  anomalies,
  appliquerResultat,
  construireGraphe,
  resoudreur,
  slugifier
} from './grimoire-parse.ts';
import type { Brouillon, Notion, ResumeGrimoire, SectionAccueil, Seance } from '#lib/shared/types.ts';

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
  __grimoireIntegriteIdx?: NodeJS.Timeout;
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
  g.__grimoireWatch.on('all', (_e, p) => {
    const rel = path.relative(config.grimoire, p);
    invalider(rel);
    surveillerIntegrite(rel);
  });
  setTimeout(indexer, 50);
}

/**
 * Signal (pas une preuve) qu'un fichier de notions/séances a changé hors du circuit d'approbation :
 * `commiter()` tourne juste après chaque écriture légitime (ecrireFichier), donc un fichier encore
 * sale dans git après le délai ci-dessous vient d'ailleurs — édition directe par Merlin, Obsidian,
 * ou autre. On notifie Pat au lieu d'annuler automatiquement : il édite aussi ses .md directement
 * (Obsidian est un accès supporté), donc un auto-annulé créerait des faux positifs destructeurs.
 */
function surveillerIntegrite(rel: string) {
  if (!/^(notions|seances)[\\/]/.test(rel)) return;
  clearTimeout(g.__grimoireIntegriteIdx);
  g.__grimoireIntegriteIdx = setTimeout(() => void verifierIntegrite(), 900);
}

async function verifierIntegrite() {
  if (!config.gitAutocommit) return;
  const sales = [...(await fichiersNonCommites('notions')), ...(await fichiersNonCommites('seances'))];
  if (!sales.length) return;
  const message = `${sales.join(', ')} a changé sans passer par un brouillon approuvé ni l'éditeur de l'Atelier. Vérifie \`git diff\` dans ~/grimoire avant de garder ou annuler (\`git checkout -- <fichier>\`).`;
  db().prepare('INSERT INTO notifications (titre, message, niveau, cree) VALUES (?, ?, ?, ?)').run("Écriture hors du circuit d'approbation", message, 'alerte', new Date().toISOString());
  emettre({ type: 'notification', titre: "Écriture hors circuit", message, niveau: 'alerte' });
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

// ─── Brouillons (intake dialogué) ─────────────────────────────────────────
// Merlin ne sait QUE proposer un brouillon (creerBrouillon, via l'outil MCP notion_proposer) :
// aucun outil ne lui permet d'écrire notions/*.md directement. Seule approuverBrouillon, déclenchée
// par Pat depuis l'Atelier, écrit le vrai fichier — et seulement avec SON explication (edits.explicationFinale),
// jamais explicationBrouillon telle quelle : c'est la frontière entre « Merlin a suggéré » et « Pat a compris ».
function ligneBrouillon(r: Record<string, unknown>): Brouillon {
  return {
    id: r.id as string,
    notionCible: (r.notion_cible as string) ?? null,
    titrePropose: r.titre_propose as string,
    type: r.type as string,
    cours: r.cours as string,
    explicationBrouillon: r.explication_brouillon as string,
    explicationPat: (r.explication_pat as string) ?? null,
    decouleDe: JSON.parse((r.decoule_de as string) || '[]'),
    meneA: JSON.parse((r.mene_a as string) || '[]'),
    pieges: JSON.parse((r.pieges as string) || '[]'),
    lacunes: JSON.parse((r.lacunes as string) || '[]'),
    statut: r.statut as Brouillon['statut'],
    cree: r.cree as string,
    decide: (r.decide as string) ?? null
  };
}

export interface NouveauBrouillon {
  notionCible?: string | null;
  titrePropose: string;
  type?: string;
  cours?: string;
  explicationBrouillon: string;
  decouleDe?: string[][];
  meneA?: string[];
  pieges?: { texte: string }[];
  lacunes?: string[];
}

export function creerBrouillon(d: NouveauBrouillon): Brouillon {
  const id = crypto.randomBytes(5).toString('hex');
  db()
    .prepare(
      `INSERT INTO brouillons (id, notion_cible, titre_propose, type, cours, explication_brouillon, decoule_de, mene_a, pieges, lacunes, cree)
       VALUES (@id, @notion_cible, @titre_propose, @type, @cours, @explication_brouillon, @decoule_de, @mene_a, @pieges, @lacunes, @cree)`
    )
    .run({
      id,
      notion_cible: d.notionCible ?? null,
      titre_propose: d.titrePropose,
      type: d.type ?? 'notion',
      cours: d.cours ?? '',
      explication_brouillon: d.explicationBrouillon,
      decoule_de: JSON.stringify(d.decouleDe ?? []),
      mene_a: JSON.stringify(d.meneA ?? []),
      pieges: JSON.stringify(d.pieges ?? []),
      lacunes: JSON.stringify(d.lacunes ?? []),
      cree: new Date().toISOString()
    });
  emettre({ type: 'notification', titre: 'Brouillon proposé', message: `Merlin propose « ${d.titrePropose} » : à écrire dans tes mots.`, niveau: 'rappel' });
  return brouillon(id)!;
}

export function listerBrouillons(statut: Brouillon['statut'] = 'attente'): Brouillon[] {
  return (db().prepare('SELECT * FROM brouillons WHERE statut = ? ORDER BY cree DESC').all(statut) as Record<string, unknown>[]).map(ligneBrouillon);
}

export function brouillon(id: string): Brouillon | null {
  const r = db().prepare('SELECT * FROM brouillons WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return r ? ligneBrouillon(r) : null;
}

function corpsNotion(titre: string, explication: string, decouleDe: string[][], meneA: string[], pieges: { date?: string; contexte?: string; texte: string }[]): string {
  const lignes = [`# ${titre}`, '', explication.trim(), ''];
  if (decouleDe.length) {
    lignes.push('## Découle de', '');
    for (const groupe of decouleDe) lignes.push(groupe.map((s) => `[[${s}]]`).join(' + '));
    lignes.push('');
  }
  if (meneA.length) {
    lignes.push('## Mène à', '');
    for (const s of meneA) lignes.push(`- [[${s}]]`);
    lignes.push('');
  }
  if (pieges.length) {
    lignes.push('## Pièges vus', '');
    for (const p of pieges) {
      const entete = [p.date, p.contexte].filter(Boolean).join(' · ');
      lignes.push(`- ${entete ? `${entete} : ` : ''}${p.texte}`);
    }
    lignes.push('');
  }
  return lignes.join('\n');
}

export class BrouillonIncomplet extends Error {}

export interface ApprobationBrouillon {
  explicationFinale: string;
  decouleDe: string[][];
  meneA: string[];
  pieges: { date?: string; contexte?: string; texte: string }[];
  titre?: string;
}

/** Écrit le vrai fichier du grimoire à partir d'un brouillon approuvé par Pat. */
export async function approuverBrouillon(id: string, edits: ApprobationBrouillon): Promise<Notion> {
  const b = brouillon(id);
  if (!b) throw new Error('Brouillon introuvable');
  if (b.statut !== 'attente') throw new Error(`Brouillon déjà ${b.statut}`);
  if (!edits.explicationFinale.trim()) throw new BrouillonIncomplet("L'explication doit venir de toi, même courte : relis ou corrige celle de Merlin, mais formule-la.");
  const titre = edits.titre ?? b.titrePropose;
  const slug = b.notionCible ?? slugifier(titre);
  const existante = notion(slug);
  const auj = aujourdhui();
  const frontmatter = [
    '---',
    `type: ${b.type}`,
    b.cours ? `cours: ${b.cours}` : null,
    `forge: ${existante?.forge ?? 'neuve'}`,
    existante?.derniereForge ? `derniere_forge: ${existante.derniereForge}` : null,
    `prochaine_forge: ${existante?.prochaineForge || auj}`,
    '---',
    ''
  ].filter((l): l is string => l != null);
  const contenu = frontmatter.join('\n') + corpsNotion(titre, edits.explicationFinale, edits.decouleDe, edits.meneA, edits.pieges);
  const rel = `notions/${slug}.md`;
  await ecrireFichier(rel, contenu, existante?.modifie ?? null, `Brouillon approuvé par Pat : ${slug}`);
  db().prepare("UPDATE brouillons SET statut = 'approuve', explication_pat = ?, decide = ? WHERE id = ?").run(edits.explicationFinale, new Date().toISOString(), id);
  return notion(slug)!;
}

export function rejeterBrouillon(id: string) {
  const b = brouillon(id);
  if (!b) throw new Error('Brouillon introuvable');
  if (b.statut !== 'attente') throw new Error(`Brouillon déjà ${b.statut}`);
  db().prepare("UPDATE brouillons SET statut = 'rejete', decide = ? WHERE id = ?").run(new Date().toISOString(), id);
}

/**
 * Enregistre un résultat RÉEL de récupération (jamais préventif) : avance ou recule l'état de
 * forge et sa prochaine échéance (SM-2 simplifié, appliquerResultat). C'est ce qui manquait pour
 * que la révision espacée soit réelle plutôt qu'une simple métadonnée jamais relue par un moteur.
 */
export async function enregistrerForge(slug: string, resultat: 'reussie' | 'aidee' | 'ratee'): Promise<Notion> {
  const n = notion(slug);
  if (!n) throw new Error(`Notion « ${slug} » introuvable`);
  const { forge, prochaine } = appliquerResultat(n.forge, resultat, aujourdhui());
  const abs = dansRacine(config.grimoire, n.chemin);
  const source = await fsp.readFile(abs, 'utf8');
  const parse = matter(source);
  parse.data.forge = forge;
  parse.data.derniere_forge = aujourdhui();
  parse.data.prochaine_forge = prochaine;
  const contenu = matter.stringify(parse.content, parse.data);
  await ecrireFichier(n.chemin, contenu, n.modifie, `Forge : ${slug} → ${forge} (${resultat})`);
  return notion(slug)!;
}

// ─── Carte du savoir (pour Merlin, via l'outil MCP carte_savoir) ──────────
// Texte compact : ce que Pat sait autour d'un sujet, les inférences qui relient les notions,
// les séances où elles ont été vues, et son « bord » de compréhension.
const sansAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VIDES = new Set(['les', 'des', 'une', 'pour', 'avec', 'dans', 'sur', 'par', 'est', 'que', 'qui', 'the', 'and']);
/** Mots significatifs, au singulier approximatif (« valeurs propres » → valeur, propre) */
const racines = (s: string) =>
  sansAccents(s)
    .split(/[^a-z0-9λ]+/)
    .filter((m) => m.length > 2 && !VIDES.has(m))
    .map((m) => (m.length > 4 ? m.replace(/[sx]$/, '') : m));

export function carteSavoir(sujet: string, profondeur = 2): string {
  const e = etat();
  const auj = aujourdhui();
  const parSlug = new Map(e.notions.map((n) => [n.slug, n]));
  const res = resoudreur(e.notions.map((n) => n.slug));
  const prerequis = (slug: string) => (parSlug.get(slug)?.decouleDe ?? []).map((gr) => gr.map((l) => res(l)));
  const enfants = new Map<string, Set<string>>();
  for (const n of e.notions) {
    for (const gr of n.decouleDe) for (const l of gr) (enfants.get(res(l).slug) ?? enfants.set(res(l).slug, new Set()).get(res(l).slug)!).add(n.slug);
    for (const l of n.meneA) (enfants.get(n.slug) ?? enfants.set(n.slug, new Set()).get(n.slug)!).add(res(l).slug);
  }

  // 1. Points de départ : le cours en entier, sinon les notions dont le texte correspond, sinon la recherche plein texte.
  const q = sansAccents(sujet.trim());
  let departs = e.notions.filter((n) => sansAccents(n.cours) === q);
  const mots = racines(sujet);
  if (!departs.length && mots.length) {
    // une notion vue dans une séance dont le sujet correspond compte aussi
    const parSeance = new Map<string, number>();
    for (const s of e.seances) {
      const t = racines(`${s.sujet} ${s.quete}`).join(' ');
      const p = mots.filter((m) => t.includes(m)).length;
      if (p) for (const l of s.notions) parSeance.set(res(l).slug, (parSeance.get(res(l).slug) ?? 0) + p);
    }
    const score = (n: Notion) => {
      const t = racines(`${n.slug} ${n.titre}`).join(' ');
      const c = racines(n.explication).join(' ');
      return mots.reduce((s, m) => s + (t.includes(m) ? 3 : 0) + (c.includes(m) ? 1 : 0), parSeance.get(n.slug) ?? 0);
    };
    // il faut toucher au moins la moitié des mots du sujet (un seul mot commun ne suffit pas)
    const seuil = Math.max(1, Math.ceil(mots.length / 2)) * 2;
    departs = e.notions.map((n) => [n, score(n)] as const).filter(([, s]) => s >= seuil).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n]) => n);
  }
  if (!departs.length && mots.length) {
    try {
      const fts = db()
        .prepare("SELECT ref FROM recherche WHERE recherche MATCH ? AND genre = 'notion' ORDER BY rank LIMIT 8")
        .all(mots.map((m) => `"${m}"*`).join(' AND ')) as { ref: string }[];
      departs = fts.map((r) => parSlug.get(r.ref)).filter((n): n is Notion => !!n);
    } catch {
      /* requête plein texte invalide : on s'en passe */
    }
  }
  if (!departs.length) {
    const cours = [...new Set(e.notions.map((n) => n.cours).filter(Boolean))].join(', ');
    return `Rien dans le grimoire sur « ${sujet} » : sujet neuf pour Pat, sonde ses prérequis.${cours ? ` Cours présents : ${cours}.` : ''}`;
  }

  // 2. Voisinage : prérequis sur `profondeur` niveaux, et ce que les points de départ débloquent (1 niveau).
  const dans = new Set(departs.map((n) => n.slug));
  let front = [...dans];
  for (let i = 0; i < profondeur; i++) {
    const suiv: string[] = [];
    for (const s of front) for (const gr of prerequis(s)) for (const p of gr) if (!dans.has(p.slug)) (dans.add(p.slug), suiv.push(p.slug));
    front = suiv;
  }
  for (const d of departs) for (const c of enfants.get(d.slug) ?? []) dans.add(c);
  const MAX = 30;
  const liste = [...dans].slice(0, MAX);

  const solide = (slug: string) => ['solide', 'maîtrisée'].includes(parSlug.get(slug)?.forge ?? '');
  const etatDe = (slug: string) => {
    const n = parSlug.get(slug);
    if (!n) return 'fantôme (cité, jamais enseigné)';
    const due = n.prochaineForge && n.prochaineForge <= auj ? ', due' : n.prochaineForge ? ` → ${n.prochaineForge}` : '';
    const p = n.pieges.at(-1);
    return `${n.forge}${due}${n.pieges.length ? ` · ⚑${n.pieges.length} « ${p!.texte.slice(0, 80)} »` : ''}`;
  };
  const lignes: string[] = [`Carte du savoir · « ${sujet} » · ${auj}`, `★ point de départ · ⇐ découle de (A + B = ensemble, une inférence) · ⇒ mène à`, ''];
  for (const slug of liste) {
    const n = parSlug.get(slug);
    lignes.push(`${departs.some((d) => d.slug === slug) ? '★' : '-'} ${slug}${n ? ` « ${n.titre} »${n.cours ? ` [${n.cours}]` : ''}` : ''} : ${etatDe(slug)}`);
    for (const gr of prerequis(slug)) lignes.push(`    ⇐ ${gr.map((p) => p.slug + (p.existe ? '' : ' (fantôme)')).join(' + ')}`);
    const ens = [...(enfants.get(slug) ?? [])].filter((c) => dans.has(c));
    if (ens.length) lignes.push(`    ⇒ ${ens.join(', ')}`);
  }
  if (dans.size > MAX) lignes.push(`(… ${dans.size - MAX} autres notions non listées : précise le sujet)`);

  // 3. Le bord : ce qui est acquis, ce qui flanche en amont, ce qui est prêt à être appris.
  const acquis = liste.filter(solide);
  // fragile = pas encore solide ET d'autres notions de la carte reposent dessus
  const fragiles = liste.filter((s) => parSlug.has(s) && !solide(s) && [...(enfants.get(s) ?? [])].some((c) => dans.has(c)));
  const prets = liste.filter((s) => !solide(s) && prerequis(s).length > 0 && prerequis(s).every((gr) => gr.every((p) => solide(p.slug))));
  lignes.push('', 'Bord de compréhension');
  lignes.push(`- acquis, base sur quoi bâtir : ${acquis.join(', ') || 'aucun'}`);
  lignes.push(`- pas encore acquis mais porteur (d'autres en dépendent) : ${fragiles.join(', ') || 'rien'}`);
  lignes.push(`- LE BORD (prérequis solides, notion pas encore acquise : commencer ici) : ${prets.join(', ') || 'rien'}`);
  const fantomes = liste.filter((s) => !parSlug.has(s));
  if (fantomes.length) lignes.push(`- jamais enseigné mais cité : ${fantomes.join(', ')}`);

  // 4. Les séances où ces notions ont été vues.
  const seances = e.seances.filter((s) => s.notions.some((l) => dans.has(res(l).slug)) || liste.some((x) => parSlug.get(x)?.seance === s.slug)).slice(0, 6);
  if (seances.length) {
    lignes.push('', 'Séances');
    for (const s of seances) {
      const vues = s.notions.map((l) => res(l).slug).filter((x) => dans.has(x));
      lignes.push(`- ${s.date} ${s.type || 'séance'} « ${s.sujet} »${vues.length ? ` : ${vues.join(', ')}` : ''}${s.retour ? ` · retour : ${s.retour.slice(0, 100)}` : ''}`);
    }
  }
  return lignes.join('\n');
}
