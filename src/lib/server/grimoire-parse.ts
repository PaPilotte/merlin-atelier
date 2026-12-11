// Analyse PURE des fichiers du grimoire (aucun accès disque ici : testable et réutilisable).
import matter from 'gray-matter';
import type { Anomalie, CarteRoyaume, Confusion, DefinitionDomaine, DomaineCarte, Notion, NoeudCarte, Piege, Raisonnement, SectionAccueil, Seance } from '#lib/shared/types.ts';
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

/** Un nom court pour la carte : ce qui précède « : » dans l'énoncé, sinon ses premiers mots. */
export function nomCourt(titre: string, max = 34): string {
  const t = titre.trim();
  const avant = t.split(/\s+:\s+/)[0].trim();
  const base = avant && avant.length <= max ? avant : t;
  if (base.length <= max) return base;
  const coupe = base.slice(0, max).replace(/\s+\S*$/, '');
  return (coupe || base.slice(0, max)) + '…';
}

/**
 * Lit l'en-tête YAML. Si le YAML est cassé (un « : » dans une valeur non guillemetée, par exemple),
 * on retombe sur une lecture ligne à ligne plutôt que de perdre tout l'en-tête : une seule virgule
 * mal placée ne doit pas faire passer toute une notion pour « neuve et sans cours ».
 */
export function lireEnTete(source: string): { data: Record<string, unknown>; contenu: string } {
  try {
    const m = matter(source);
    return { data: m.data ?? {}, contenu: m.content };
  } catch {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
    if (!m) return { data: {}, contenu: source };
    const data: Record<string, unknown> = {};
    for (const ligne of m[1].split(/\r?\n/)) {
      const k = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(ligne);
      if (k) data[k[1]] = k[2].replace(/\s+#.*$/, '').replace(/^(["'])(.*)\1$/, '$2').trim();
    }
    return { data, contenu: source.slice(m[0].length) };
  }
}

const RE_PIEGE = /^[-*]\s*(\d{4}-\d{2}-\d{2})?\s*(?:·\s*)?([^:]*?)\s*:\s*(.+)$/;

export function analyserNotion(slug: string, chemin: string, source: string, modifie = 0): Notion {
  const { data, contenu } = lireEnTete(source);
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
  const confondAvec: { lien: string; note: string }[] = [];
  for (const ligne of (parTitre.get('ne pas confondre avec') ?? '').split('\n')) {
    const l = liensWiki(ligne);
    if (!l.length) continue;
    const note = ligne.replace(/^[-*]\s*/, '').replace(/\[\[[^\]]*\]\]/g, '').replace(/^[\s:·—–-]+/, '').trim();
    confondAvec.push({ lien: l[0], note });
  }
  const pieges: Piege[] = [];
  for (const ligne of (parTitre.get('pieges vus') ?? '').split('\n')) {
    const t = ligne.trim();
    if (!/^[-*]\s+\S/.test(t)) continue;
    const m = RE_PIEGE.exec(t);
    // « 2026-12-04 · pratique : texte » : le contexte est un mot court. Un « : » plus loin dans la phrase
    // (« … d'une symétrique : vecteurs orthogonaux ») ne doit pas la couper en deux.
    const contexteCourt = m && (m[2] ?? '').trim().length <= 24 && !/[()]/.test(m[2] ?? '');
    if (m && !/^AAAA/.test(t.slice(2)) && contexteCourt) pieges.push({ date: m[1] ?? '', contexte: (m[2] ?? '').trim(), texte: m[3].trim() });
    else if (m && m[1] && !/^AAAA/.test(t.slice(2))) pieges.push({ date: m[1], contexte: '', texte: t.replace(/^[-*]\s*\d{4}-\d{2}-\d{2}\s*(?:·\s*)?/, '').trim() });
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
    confondAvec,
    nom: String(data.nom ?? '').trim() || nomCourt(titre),
    theme: String(data.theme ?? '').trim(),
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

export function anomalies(notions: Notion[], seances: Seance[], accueil: SectionAccueil[], aujourdhui: string, coursAvecCarte: ReadonlySet<string> = new Set(), themesConnus: ReadonlyMap<string, ReadonlySet<string>> = new Map()): Anomalie[] {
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
    if (n.theme && themesConnus.has(n.cours) && !themesConnus.get(n.cours)!.has(slugifier(n.theme)))
      out.push({ gravite: 'attention', slug: n.slug, message: `Thème « ${n.theme} » absent de domaines/${n.cours}.yaml : la carte lui crée un thème provisoire.` });
    if (coursAvecCarte.has(n.cours) && !n.theme) out.push({ gravite: 'info', slug: n.slug, message: 'Pas de thème (`theme:` dans l’en-tête) : elle reste « à ranger » sur la carte du royaume.' });
    for (const cf of n.confondAvec) if (!res(cf.lien).existe) out.push({ gravite: 'info', slug: n.slug, message: `Ne pas confondre avec [[${cf.lien}]], qui n'a pas de note.` });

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

// ─── Graphe plat (structure de données ; l'affichage est la carte du royaume, voir construireCarte) ───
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

// ─── La carte du royaume ──────────────────────────────────────────────────
// Un domaine (un cours, une quête libre) = un graphe à niveaux : régions → thèmes → notions.
// Les thèmes sont décrits dans ~/grimoire/domaines/<COURS>.yaml ; chaque notion porte `theme:` et `nom:`.

const chaine = (v: unknown) => (v == null ? '' : String(v).trim());

/** Lit un fichier domaines/<COURS>.yaml (le YAML nu, sans les tirets). */
export function analyserDomaine(source: string, coursParDefaut = ''): DefinitionDomaine | null {
  let d: Record<string, unknown>;
  try {
    d = matter('---\n' + source + '\n---').data ?? {};
  } catch {
    return null;
  }
  const liste = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const cours = chaine(d.cours) || coursParDefaut;
  if (!cours) return null;
  return {
    cours,
    titre: chaine(d.titre) || cours,
    royaume: chaine(d.royaume),
    legende: chaine(d.legende),
    couleur: chaine(d.couleur),
    embleme: chaine(d.embleme),
    regions: liste(d.regions).map((r) => ({
      id: slugifier(chaine(r.id) || chaine(r.titre)),
      titre: chaine(r.titre) || chaine(r.id),
      embleme: chaine(r.embleme),
      essence: chaine(r.essence),
      legende: chaine(r.legende)
    })),
    themes: liste(d.themes).map((t) => ({
      id: slugifier(chaine(t.id) || chaine(t.titre)),
      titre: chaine(t.titre) || chaine(t.id),
      region: slugifier(chaine(t.region)),
      embleme: chaine(t.embleme),
      essence: chaine(t.essence),
      formule: chaine(t.formule),
      legende: chaine(t.legende)
    }))
  };
}

const humaniser = (id: string) => (id ? id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ') : id);

export function construireCarte(notions: Notion[], defs: DefinitionDomaine[], aujourdhui: string): CarteRoyaume {
  const res = resoudreur(notions.map((n) => n.slug));
  const parSlug = new Map(notions.map((n) => [n.slug, n]));
  const cours = new Set<string>();
  for (const d of defs) cours.add(d.cours);
  for (const n of notions) cours.add(n.cours);
  const defDe = new Map(defs.map((d) => [d.cours, d]));
  const domaines: DomaineCarte[] = [];

  for (const c of cours) {
    const def = defDe.get(c);
    const siennes = notions.filter((n) => n.cours === c);
    const slugs = new Set(siennes.map((n) => n.slug));
    const noeuds: NoeudCarte[] = [];
    const vide = { embleme: '', essence: '', formule: '', legende: '' };
    const groupe = (id: string, genre: 'region' | 'theme' | 'notion', titre: string, parent: string | null, extra: Partial<NoeudCarte> = {}): NoeudCarte => ({
      id,
      genre,
      parent,
      enfants: [],
      titre,
      nom: titre,
      ...vide,
      type: 'notion',
      forge: '',
      due: false,
      pieges: 0,
      prochaine: '',
      ...extra
    });

    // Régions et thèmes déclarés, puis thèmes découverts dans les notes, puis « à ranger ».
    const regions = new Map<string, NoeudCarte>();
    const themes = new Map<string, NoeudCarte>();
    for (const r of def?.regions ?? []) regions.set(r.id, groupe(`r:${r.id}`, 'region', r.titre, null, { embleme: r.embleme, essence: r.essence, legende: r.legende }));
    for (const t of def?.themes ?? []) {
      const reg = t.region && regions.has(t.region) ? regions.get(t.region)!.id : null;
      themes.set(t.id, groupe(`t:${t.id}`, 'theme', t.titre, reg, { embleme: t.embleme, essence: t.essence, formule: t.formule, legende: t.legende }));
    }
    const aRanger: string[] = [];
    for (const n of siennes) {
      const id = slugifier(n.theme);
      if (!id) {
        aRanger.push(n.slug);
        if (!themes.has('a-ranger')) themes.set('a-ranger', groupe('t:a-ranger', 'theme', 'À ranger', null, { essence: 'Notions pas encore rangées dans un thème.', embleme: '?' }));
      } else if (!themes.has(id)) themes.set(id, groupe(`t:${id}`, 'theme', humaniser(id), null));
    }

    // Les notions, dans l'ordre des prérequis au sein de chaque thème.
    const dansTheme = (n: Notion) => themes.get(slugifier(n.theme) || 'a-ranger')!;
    const feuilles = new Map<string, NoeudCarte>();
    for (const n of siennes) {
      const t = dansTheme(n);
      feuilles.set(
        n.slug,
        groupe(n.slug, 'notion', n.titre, t.id, {
          nom: n.nom,
          type: n.type === 'fondation' ? 'fondation' : n.type === 'carte' ? 'carte' : 'notion',
          forge: n.forge,
          due: !!n.prochaineForge && n.prochaineForge <= aujourdhui,
          pieges: n.pieges.length,
          prochaine: n.prochaineForge
        })
      );
    }

    // Raisonnements internes au domaine : « Découle de » (un par ligne) + « Mène à » non réciproques.
    const raisonnements: Raisonnement[] = [];
    const vus = new Set<string>();
    const ajouter = (premisses: string[], conclusion: string) => {
      const p = [...new Set(premisses)].filter((x) => x !== conclusion);
      if (!p.length || !slugs.has(conclusion) || !p.every((x) => slugs.has(x))) return;
      const cle = [...p].sort().join('+') + '>' + conclusion;
      if (vus.has(cle)) return;
      vus.add(cle);
      raisonnements.push({ premisses: p, conclusion });
    };
    for (const n of siennes)
      for (const g of n.decouleDe) {
        const rs = g.map((l) => res(l)).filter((r) => r.existe).map((r) => r.slug);
        if (rs.length === g.length) ajouter(rs, n.slug);
      }
    for (const n of siennes)
      for (const l of n.meneA) {
        const r = res(l);
        if (!r.existe) continue;
        const cible = parSlug.get(r.slug);
        const dejaVu = raisonnements.some((x) => x.conclusion === r.slug && x.premisses.includes(n.slug));
        if (cible && !dejaVu) ajouter([n.slug], r.slug);
      }

    // Ordre dans un thème : les prérequis d'abord (tri topologique stable, puis nom).
    const ordre = (ids: string[]) => {
      const dans = new Set(ids);
      const entrants = new Map(ids.map((i) => [i, new Set<string>()]));
      for (const r of raisonnements) if (dans.has(r.conclusion)) for (const p of r.premisses) if (dans.has(p)) entrants.get(r.conclusion)!.add(p);
      const sortie: string[] = [];
      const restant = new Set([...ids].sort((a, b) => (feuilles.get(a)!.nom).localeCompare(feuilles.get(b)!.nom, 'fr')));
      while (restant.size) {
        const pret = [...restant].find((i) => [...entrants.get(i)!].every((p) => !restant.has(p) || p === i)) ?? [...restant][0];
        sortie.push(pret);
        restant.delete(pret);
      }
      return sortie;
    };
    const parTheme = new Map<string, string[]>();
    for (const n of siennes) {
      const t = dansTheme(n).id;
      (parTheme.get(t) ?? parTheme.set(t, []).get(t)!).push(n.slug);
    }
    for (const [tid, ids] of parTheme) {
      const t = [...themes.values()].find((x) => x.id === tid)!;
      t.enfants = ordre(ids);
    }

    // Assemblage : on ne garde que les groupes non vides (les régions sans thème disparaissent).
    const themesGardes = [...themes.values()].filter((t) => t.enfants.length);
    for (const r of regions.values()) r.enfants = themesGardes.filter((t) => t.parent === r.id).map((t) => t.id);
    const regionsGardees = [...regions.values()].filter((r) => r.enfants.length);
    for (const t of themesGardes) if (t.parent && !regionsGardees.some((r) => r.id === t.parent)) t.parent = null;
    noeuds.push(...regionsGardees, ...themesGardes, ...[...feuilles.values()]);

    const parEtat: Record<string, number> = { neuve: 0, fragile: 0, solide: 0, 'maîtrisée': 0 };
    for (const n of siennes) parEtat[n.forge] = (parEtat[n.forge] ?? 0) + 1;

    // Confusions (symétriques, sans doublon)
    const confusions: Confusion[] = [];
    const paires = new Set<string>();
    for (const n of siennes)
      for (const cf of n.confondAvec) {
        const r = res(cf.lien);
        if (!r.existe || !slugs.has(r.slug) || r.slug === n.slug) continue;
        const cle = [n.slug, r.slug].sort().join('|');
        if (paires.has(cle)) continue;
        paires.add(cle);
        confusions.push({ a: n.slug, b: r.slug, note: cf.note });
      }

    if (!def && !siennes.length) continue;
    domaines.push({
      cours: c,
      titre: def?.titre ?? (c || 'Hors cours'),
      royaume: def?.royaume ?? '',
      legende: def?.legende ?? '',
      couleur: def?.couleur ?? '',
      embleme: def?.embleme ?? '',
      noeuds,
      raisonnements,
      confusions,
      total: siennes.length,
      dues: siennes.filter((n) => n.prochaineForge && n.prochaineForge <= aujourdhui).length,
      parEtat,
      aRanger
    });
  }
  // Les domaines habités d'abord (plus de notions d'abord), puis les terres encore inconnues.
  domaines.sort((a, b) => Number(!a.total) - Number(!b.total) || b.total - a.total || a.cours.localeCompare(b.cours));
  return { aujourdhui, domaines };
}
