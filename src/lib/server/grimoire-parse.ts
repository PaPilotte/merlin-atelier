// Analyse PURE des fichiers du grimoire (aucun accès disque ici : testable et réutilisable).
import matter from 'gray-matter';
import type { Anomalie, Notion, Piege, SectionAccueil, Seance } from '#lib/shared/types.ts';
import { ETATS_FORGE } from '#lib/shared/types.ts';

export function sansAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function slugifier(s: string): string {
  return sansAccents(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** [[cible|alias]] ou [[cible#titre]] → « cible » */
export function liensWiki(texte: string): string[] {
  const out: string[] = [];
  const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texte))) {
    const c = m[1].trim();
    if (c && !/^(notion-[abc]|…|\.\.\.)$/.test(c)) out.push(c);
  }
  return out;
}

function dateTexte(v: unknown): string {
  if (v == null || v === '') return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).trim();
}

function sections(corps: string): { avant: string; parTitre: Map<string, string> } {
  const parTitre = new Map<string, string>();
  const morceaux = corps.split(/^##\s+(.+)$/m);
  const avant = morceaux[0];
  for (let i = 1; i < morceaux.length; i += 2) {
    parTitre.set(sansAccents(morceaux[i].trim().toLowerCase()), morceaux[i + 1] ?? '');
  }
  return { avant, parTitre };
}

const RE_PIEGE = /^[-*]\s*(\d{4}-\d{2}-\d{2})?\s*(?:·\s*)?([^:]*?)\s*:\s*(.+)$/;

export function analyserNotion(slug: string, chemin: string, source: string, modifie = 0): Notion {
  let data: Record<string, unknown> = {};
  let contenu = source;
  try {
    const m = matter(source);
    data = m.data ?? {};
    contenu = m.content;
  } catch {
    // frontmatter cassé : on garde le texte brut, le lint le signalera
  }
  const h1 = /^#\s+(.+)$/m.exec(contenu);
  const titre = h1 ? h1[1].trim() : slug;
  const apresTitre = h1 ? contenu.slice(h1.index + h1[0].length) : contenu;
  const { avant, parTitre } = sections(apresTitre);

  const decouleDe: string[][] = [];
  for (const ligne of (parTitre.get('decoule de') ?? '').split('\n')) {
    const l = liensWiki(ligne);
    if (l.length) decouleDe.push(l);
  }
  const meneA = liensWiki(parTitre.get('mene a') ?? '');
  const pieges: Piege[] = [];
  for (const ligne of (parTitre.get('pieges vus') ?? '').split('\n')) {
    const t = ligne.trim();
    if (!/^[-*]\s+\S/.test(t)) continue;
    const m = RE_PIEGE.exec(t);
    if (m && !/^AAAA/.test(t.slice(2))) pieges.push({ date: m[1] ?? '', contexte: (m[2] ?? '').trim(), texte: m[3].trim() });
    else if (!/AAAA-MM-JJ/.test(t)) pieges.push({ date: '', contexte: '', texte: t.replace(/^[-*]\s+/, '') });
  }

  return {
    slug,
    chemin,
    titre,
    type: String(data.type ?? 'notion'),
    cours: String(data.cours ?? '').trim(),
    seance: String(data.seance ?? '').trim(),
    forge: String(data.forge ?? 'neuve').trim(),
    derniereForge: dateTexte(data.derniere_forge),
    prochaineForge: dateTexte(data.prochaine_forge),
    decouleDe,
    meneA,
    pieges,
    corps: contenu.trim(),
    explication: avant.trim(),
    lignes: contenu.split('\n').filter((l) => l.trim()).length,
    modifie
  };
}

export function analyserSeance(slug: string, chemin: string, source: string, modifie = 0): Seance {
  const h1 = /^#\s+(.+)$/m.exec(source);
  const titre = h1 ? h1[1].trim() : slug;
  const [dateBrute, ...reste] = titre.split('·');
  const champ = (nom: string) => {
    const re = new RegExp(`^[-*]\\s*\\*\\*${nom}\\*\\*\\s*:\\s*(.*)$`, 'im');
    return (re.exec(source)?.[1] ?? '').trim();
  };
  const dateFichier = /^(\d{4}-\d{2}-\d{2})/.exec(slug)?.[1] ?? '';
  const date = /\d{4}-\d{2}-\d{2}/.exec(dateBrute)?.[0] ?? dateFichier;
  return {
    slug,
    chemin,
    date,
    sujet: (reste.join('·').trim() || titre).replace(/^Sujet$/, slug),
    type: champ('Type').toLowerCase(),
    quete: champ('Quête').replace(/^«\s*|\s*»$/g, ''),
    notions: liensWiki(champ('Notions consignées')),
    retour: champ('Retour de Pat'),
    corps: source,
    modifie
  };
}

export function analyserAccueil(source: string): SectionAccueil[] {
  const out: SectionAccueil[] = [];
  let session = '';
  let courante: SectionAccueil | null = null;
  for (const ligne of source.split('\n')) {
    const h2 = /^##\s+(.+)$/.exec(ligne);
    const h3 = /^###\s+(.+)$/.exec(ligne);
    if (h2 && !h3) {
      session = h2[1].trim();
      courante = null;
      continue;
    }
    if (h3) {
      const titre = h3[1].trim();
      courante = { session, titre, code: titre.split('·')[0].trim(), notions: [] };
      out.push(courante);
      continue;
    }
    if (courante) courante.notions.push(...liensWiki(ligne));
  }
  return out;
}

/** Index de résolution : un lien [[X]] pointe vers un slug existant, ou vers un fantôme. */
export function resoudreur(slugs: Iterable<string>) {
  const exact = new Set(slugs);
  const parSlugifie = new Map<string, string>();
  for (const s of exact) parSlugifie.set(slugifier(s), s);
  return (lien: string): { slug: string; existe: boolean } => {
    if (exact.has(lien)) return { slug: lien, existe: true };
    const s = parSlugifie.get(slugifier(lien));
    return s ? { slug: s, existe: true } : { slug: slugifier(lien) || lien, existe: false };
  };
}

export function anomalies(notions: Notion[], seances: Seance[], accueil: SectionAccueil[], aujourdhui: string): Anomalie[] {
  const out: Anomalie[] = [];
  const res = resoudreur(notions.map((n) => n.slug));
  const parSlug = new Map(notions.map((n) => [n.slug, n]));
  const dansAccueil = new Set(accueil.flatMap((s) => s.notions.map((l) => res(l).slug)));

  for (const n of notions) {
    if (!ETATS_FORGE.includes(n.forge as never))
      out.push({ gravite: 'erreur', slug: n.slug, message: `État de forge inconnu « ${n.forge} » (attendu : neuve, fragile, solide, maîtrisée).` });
    if (!n.prochaineForge) out.push({ gravite: 'attention', slug: n.slug, message: 'Pas de date de prochaine forge : elle ne sera jamais due.' });
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(n.prochaineForge))
      out.push({ gravite: 'erreur', slug: n.slug, message: `Date de prochaine forge illisible « ${n.prochaineForge} ».` });
    if (n.lignes > 15) out.push({ gravite: 'info', slug: n.slug, message: `${n.lignes} lignes : contient probablement deux notions.` });
    if (!dansAccueil.has(n.slug)) out.push({ gravite: 'info', slug: n.slug, message: 'Absente de la carte (ACCUEIL.md).' });

    for (const groupe of n.decouleDe)
      for (const l of groupe) {
        const r = res(l);
        if (!r.existe) out.push({ gravite: 'info', slug: n.slug, message: `Découle de [[${l}]], qui n'a pas encore de note.` });
        else if (!parSlug.get(r.slug)!.meneA.some((x) => res(x).slug === n.slug))
          out.push({ gravite: 'attention', slug: r.slug, message: `Lien à compléter : « ${r.slug} » devrait mener à « ${n.slug} » (Mène à).` });
      }
    for (const l of n.meneA) {
      const r = res(l);
      if (!r.existe) out.push({ gravite: 'info', slug: n.slug, message: `Mène à [[${l}]], qui n'a pas encore de note.` });
      else if (!parSlug.get(r.slug)!.decouleDe.some((g) => g.some((x) => res(x).slug === n.slug)))
        out.push({ gravite: 'attention', slug: r.slug, message: `Lien à compléter : « ${r.slug} » devrait découler de « ${n.slug} » (Découle de).` });
    }
  }
  for (const s of seances)
    for (const l of s.notions)
      if (!res(l).existe) out.push({ gravite: 'info', message: `Séance ${s.slug} : [[${l}]] n'a pas de note.` });

  void aujourdhui;
  return out;
}

// ─── Graphe ───────────────────────────────────────────────────────────────
export interface NoeudGraphe {
  id: string;
  genre: 'notion' | 'fantome' | 'jonction';
  titre: string;
  cours: string;
  forge: string;
  due: boolean;
  pieges: number;
}
export interface AreteGraphe {
  source: string;
  cible: string;
  genre: 'premisse' | 'conclusion' | 'simple';
}

export function construireGraphe(notions: Notion[], aujourdhui: string) {
  const res = resoudreur(notions.map((n) => n.slug));
  const noeuds = new Map<string, NoeudGraphe>();
  const aretes = new Map<string, AreteGraphe>();
  for (const n of notions)
    noeuds.set(n.slug, {
      id: n.slug,
      genre: 'notion',
      titre: n.titre,
      cours: n.cours,
      forge: n.forge,
      due: !!n.prochaineForge && n.prochaineForge <= aujourdhui,
      pieges: n.pieges.length
    });
  const fantome = (slug: string, lien: string) => {
    if (!noeuds.has(slug)) noeuds.set(slug, { id: slug, genre: 'fantome', titre: lien, cours: '', forge: '', due: false, pieges: 0 });
  };
  const ajouter = (a: AreteGraphe) => aretes.set(`${a.source}>${a.cible}`, a);

  for (const n of notions) {
    n.decouleDe.forEach((groupe, i) => {
      const premisses = groupe.map((l) => {
        const r = res(l);
        if (!r.existe) fantome(r.slug, l);
        return r.slug;
      });
      if (premisses.length === 1) ajouter({ source: premisses[0], cible: n.slug, genre: 'simple' });
      else {
        // Une jonction « + » : ces prémisses, ENSEMBLE, impliquent la notion.
        const j = `⊕${n.slug}#${i}`;
        noeuds.set(j, { id: j, genre: 'jonction', titre: 'ensemble', cours: n.cours, forge: '', due: false, pieges: 0 });
        premisses.forEach((p) => ajouter({ source: p, cible: j, genre: 'premisse' }));
        ajouter({ source: j, cible: n.slug, genre: 'conclusion' });
      }
    });
  }
  // « Mène à » non réciproques : on les montre quand même.
  for (const n of notions)
    for (const l of n.meneA) {
      const r = res(l);
      if (!r.existe) fantome(r.slug, l);
      const dejaVia = [...aretes.values()].some(
        (a) => (a.source === n.slug && a.cible === r.slug) || (a.source === n.slug && a.cible.startsWith(`⊕${r.slug}#`))
      );
      if (!dejaVia) ajouter({ source: n.slug, cible: r.slug, genre: 'simple' });
    }
  return { noeuds: [...noeuds.values()], aretes: [...aretes.values()] };
}

/** Règles de la forge (skill merlin-grimoire), pour l'aperçu « que se passerait-il si… » */
export function ajouterJours(date: string, n: number): string {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function appliquerResultat(
  forge: string,
  resultat: 'reussie' | 'aidee' | 'ratee',
  aujourdhui: string
): { forge: string; prochaine: string } {
  const ordre = ['neuve', 'fragile', 'solide', 'maîtrisée'];
  if (resultat === 'ratee') return { forge: 'fragile', prochaine: ajouterJours(aujourdhui, 1) };
  if (resultat === 'aidee') return { forge: forge === 'neuve' ? 'fragile' : forge, prochaine: ajouterJours(aujourdhui, 2) };
  const i = Math.min(ordre.indexOf(forge) + 1, ordre.length - 1);
  const suivant = ordre[Math.max(i, 1)];
  const delai = suivant === 'fragile' ? 3 : suivant === 'solide' ? 7 : 21;
  return { forge: suivant, prochaine: ajouterJours(aujourdhui, delai) };
}
