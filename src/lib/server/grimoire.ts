import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { watch, type FSWatcher } from 'chokidar';
import { config, dossiers, dansRacine, aujourdhui } from './config.ts';
import { emettre } from './bus.ts';
import { db } from './db.ts';
import { commiter } from './git.ts';
import { listerBriefings, preparerAudio } from './briefing.ts';
import { voixDisponible } from './voix.ts';
import {
  analyserAccueil,
  analyserNotion,
  analyserSeance,
  anomalies,
  analyserDomaine,
  construireCarte,
  construireGraphe,
  resoudreur
} from './grimoire-parse.ts';
import type { DefinitionDomaine, Notion, ResumeGrimoire, SectionAccueil, Seance } from '#lib/shared/types.ts';

interface Etat {
  racine: string;
  notions: Notion[];
  seances: Seance[];
  accueil: SectionAccueil[];
  domaines: DefinitionDomaine[];
  domainesIllisibles: string[];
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
  const domaines: DefinitionDomaine[] = [];
  const domainesIllisibles: string[] = [];
  const dossierDomaines = path.join(config.grimoire, 'domaines');
  if (fs.existsSync(dossierDomaines))
    for (const f of fs.readdirSync(dossierDomaines).filter((n) => /\.ya?ml$/.test(n) && !n.startsWith('_') && !n.startsWith('.'))) {
      const d = analyserDomaine(fs.readFileSync(path.join(dossierDomaines, f), 'utf8'), f.replace(/\.ya?ml$/, ''));
      if (d) domaines.push(d);
      else domainesIllisibles.push(f);
    }
  const e = { racine: config.grimoire, notions, seances, accueil, domaines, domainesIllisibles, charge: Date.now() };
  // Pas de cache tant que le dossier n'existe pas (ni surveillance) : on relira au prochain appel.
  if (g.__grimoireWatch) g.__grimoire = e;
  return e;
}

let minuteurBriefing: NodeJS.Timeout | undefined;
function invalider(rel: string) {
  g.__grimoire = null;
  // Un briefing vient d'être écrit ou modifié : l'audio se prépare tout de suite, pour qu'il soit prêt au réveil.
  if (/^briefings\/[^/]+\.md$/.test(rel.replace(/\\/g, '/')) && voixDisponible()) {
    clearTimeout(minuteurBriefing);
    minuteurBriefing = setTimeout(() => {
      for (const b of listerBriefings().filter((x) => !x.essai).slice(0, 2)) void preparerAudio(b.slug).catch(() => {});
    }, 3000);
  }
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

export function carte() {
  const e = etat();
  return construireCarte(e.notions, e.domaines, aujourdhui());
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
    anomalies: [
      ...e.domainesIllisibles.map((f) => ({ gravite: 'erreur' as const, message: `domaines/${f} est illisible (YAML invalide : une phrase avec « : » doit être entre guillemets). Le royaume s'affiche sans ses régions ni ses titres.` })),
      ...anomalies(e.notions, e.seances, e.accueil, auj, new Set(e.domaines.map((d) => d.cours)), new Map(e.domaines.map((d) => [d.cours, new Set(d.themes.map((t) => t.id))])))
    ]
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
