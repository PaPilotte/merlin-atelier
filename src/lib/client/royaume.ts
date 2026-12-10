// Moteur de la carte du royaume : pur (aucun DOM, aucun d3), donc testable.
//
// Un domaine est un arbre à trois niveaux : régions → thèmes → notions. La carte n'en montre qu'une
// « coupe » : un groupe fermé est un seul médaillon, un groupe ouvert montre ses enfants. Les liens
// sont recalculés pour chaque coupe : entre deux médaillons, tous les raisonnements qui les relient
// se fondent en un seul trait épaissi (« ×3 ») ; entre deux notions, on voit le raisonnement lui-même.
import type { DomaineCarte, NoeudCarte } from '#lib/shared/types.ts';

export const R_REGION = 84;
export const R_THEME = 60;
export const PAS_NIVEAU = 84; // écart vertical entre deux niveaux de raisonnement dans un thème ouvert
export const HAUT_PILULE = 32;
export const LIBELLE = 62; // hauteur du libellé sous un médaillon
const MARGE_THEME = 86;

export type GenreVis = 'region' | 'theme' | 'notion' | 'jonction';
/**
 * infere     : une notion en fonde une autre (flèche pleine)
 * ensemble   : une prémisse qui n'agit qu'AVEC les autres (rejoint une jonction)
 * agrege     : plusieurs raisonnements entre deux groupes fermés (trait épais, compté)
 * confusion  : deux notions qu'on prend l'une pour l'autre (pointillés, « ≠ »)
 */
export type GenreLien = 'infere' | 'ensemble' | 'agrege' | 'confusion';

export interface Vis {
  id: string;
  genre: GenreVis;
  n: NoeudCarte | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
  w: number; // taille pleine (collision, dessin)
  h: number;
  dy: number; // décalage du centre de la boîte (les libellés des médaillons pendent dessous)
  cibleY: number;
  chaine: string[]; // ancêtres dans l'arbre, du sommet vers le parent
  racine: number; // rang du groupe racine (pour la teinte)
  index: number;
}

export interface Lien {
  cle: string;
  source: Vis;
  target: Vis;
  genre: GenreLien;
  n: number; // nombre de raisonnements fondus dans ce trait
  inf: number[]; // indices des raisonnements concernés
  notes: string[]; // confusions : ce que dit la note
  bomb?: number; // côté et amplitude de la courbure retenus (stable d'une image à l'autre)
  a?: string; // confusions : slugs d'origine
  b?: string;
}

export interface Territoire {
  id: string;
  n: NoeudCarte;
  profondeur: number;
  racine: number;
  membres: Vis[];
}

export interface Prepare {
  dom: DomaineCarte;
  noeud: Map<string, NoeudCarte>;
  parent: Map<string, string | null>;
  racines: string[];
  niveauLocal: Map<string, number>;
  niveauTheme: Map<string, number>; // rang d'un thème parmi ses frères (0 = fondation)
  haut: Map<string, number>;
  centreY: Map<string, number>;
  rangRacine: Map<string, number>;
  prerequis: Map<string, string[]>; // conclusion → prémisses (toutes lignes confondues)
  consequences: Map<string, string[]>;
}

function aplatir<T>(m: Map<string, T[]>, k: string): T[] {
  return m.get(k) ?? m.set(k, []).get(k)!;
}

/** Niveaux de raisonnement et hauteurs de thèmes : calculés une fois par domaine. */
export function preparer(dom: DomaineCarte): Prepare {
  const noeud = new Map(dom.noeuds.map((n) => [n.id, n]));
  const parent = new Map(dom.noeuds.map((n) => [n.id, n.parent]));
  const racines = dom.noeuds.filter((n) => n.parent === null && n.genre !== 'notion').map((n) => n.id);
  const rangRacine = new Map<string, number>();
  const racineDe = (id: string): string => {
    let c = id;
    while (parent.get(c)) c = parent.get(c)!;
    return c;
  };
  racines.forEach((r, i) => rangRacine.set(r, i));
  for (const n of dom.noeuds) rangRacine.set(n.id, rangRacine.get(racineDe(n.id)) ?? 0);

  const prerequis = new Map<string, string[]>();
  const consequences = new Map<string, string[]>();
  for (const r of dom.raisonnements)
    for (const p of r.premisses) {
      aplatir(prerequis, r.conclusion).push(p);
      aplatir(consequences, p).push(r.conclusion);
    }

  // Niveau local : plus long chemin de prérequis à l'intérieur du même thème.
  const niveauLocal = new Map<string, number>();
  const memo = new Map<string, number>();
  const pile = new Set<string>();
  const niv = (s: string): number => {
    if (memo.has(s)) return memo.get(s)!;
    if (pile.has(s)) return 0; // cycle : on coupe
    pile.add(s);
    const t = parent.get(s);
    const v = Math.max(-1, ...(prerequis.get(s) ?? []).filter((p) => parent.get(p) === t).map(niv)) + 1;
    pile.delete(s);
    memo.set(s, v);
    return v;
  };
  const feuilles = dom.noeuds.filter((n) => n.genre === 'notion');
  for (const f of feuilles) niveauLocal.set(f.id, niv(f.id));

  const themes = dom.noeuds.filter((n) => n.genre === 'theme');
  const maxNiv = new Map<string, number>();
  for (const t of themes) maxNiv.set(t.id, Math.max(0, ...t.enfants.map((s) => niveauLocal.get(s) ?? 0)));
  const hauteur = new Map<string, number>();
  for (const t of themes) hauteur.set(t.id, (maxNiv.get(t.id)! + 1) * PAS_NIVEAU + MARGE_THEME);

  // Ordre vertical des thèmes d'une même région : les fondations en haut (graphe orienté, cycles coupés).
  const preds = new Map<string, Set<string>>();
  for (const r of dom.raisonnements) {
    const tc = parent.get(r.conclusion);
    if (!tc) continue;
    for (const p of r.premisses) {
      const tp = parent.get(p);
      if (tp && tp !== tc && parent.get(tp) === parent.get(tc)) (preds.get(tc) ?? preds.set(tc, new Set()).get(tc)!).add(tp);
    }
  }
  const haut = new Map<string, number>();
  const niveauTheme = new Map<string, number>();
  const etat = new Map<string, 0 | 1 | 2>();
  const calculerHaut = (t: string): number => {
    if (haut.has(t)) return haut.get(t)!;
    if (etat.get(t) === 1) return 0; // arête retour : ignorée
    etat.set(t, 1);
    let v = 0;
    let nv = 0;
    for (const p of preds.get(t) ?? []) {
      if (etat.get(p) === 1) continue;
      v = Math.max(v, calculerHaut(p) + hauteur.get(p)!);
      nv = Math.max(nv, (niveauTheme.get(p) ?? 0) + 1);
    }
    etat.set(t, 2);
    haut.set(t, v);
    niveauTheme.set(t, nv);
    return v;
  };
  for (const t of themes) calculerHaut(t.id);

  const centreY = new Map<string, number>();
  for (const t of themes) centreY.set(t.id, haut.get(t.id)! + hauteur.get(t.id)! / 2);
  const regions = dom.noeuds.filter((n) => n.genre === 'region');
  for (const r of regions) {
    const ts = r.enfants.filter((t) => haut.has(t));
    const h0 = Math.min(...ts.map((t) => haut.get(t)!));
    const h1 = Math.max(...ts.map((t) => haut.get(t)! + hauteur.get(t)!));
    centreY.set(r.id, ts.length ? (h0 + h1) / 2 : 0);
  }
  // Centrage vertical global : le milieu de la carte est à y = 0.
  const ys = [...centreY.values()];
  const milieu = ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0;
  for (const [k, v] of centreY) centreY.set(k, v - milieu);
  for (const [k, v] of haut) haut.set(k, v - milieu);

  return { dom, noeud, parent, racines, niveauLocal, niveauTheme, haut, centreY, rangRacine, prerequis, consequences };
}

/** Tous les prérequis (amont) et toutes les conséquences (aval) d'une notion, récursivement. */
export function lignee(P: Prepare, slug: string): { amont: Set<string>; aval: Set<string> } {
  const parcourir = (m: Map<string, string[]>) => {
    const vu = new Set<string>();
    const pile = [slug];
    while (pile.length) for (const x of m.get(pile.pop()!) ?? []) if (!vu.has(x) && x !== slug) (vu.add(x), pile.push(x));
    return vu;
  };
  return { amont: parcourir(P.prerequis), aval: parcourir(P.consequences) };
}

export function ancetres(P: Prepare, id: string): string[] {
  const c: string[] = [];
  let p = P.parent.get(id) ?? null;
  while (p) {
    c.unshift(p);
    p = P.parent.get(p) ?? null;
  }
  return c;
}

/** Les groupes à ouvrir pour que `id` soit visible. */
export function ouvrirPour(P: Prepare, id: string, ouverts: ReadonlySet<string>): Set<string> {
  const s = new Set(ouverts);
  for (const a of ancetres(P, id)) s.add(a);
  return s;
}

export interface Coupe {
  noeuds: Vis[];
  liens: Lien[];
  parId: Map<string, Vis>;
  repDe: Map<string, Vis>;
  territoires: Territoire[];
}

/** Les régions : côte à côte, ou l'une sous l'autre sur un écran étroit. */
function ligneRegion(P: Prepare, id: string, etroit: boolean): number {
  if (!etroit) return 0;
  const m = P.racines.length;
  return ((P.rangRacine.get(id) ?? 0) - (m - 1) / 2) * (R_REGION * 2 + LIBELLE + 70);
}

/** Position de départ d'un groupe ou d'une notion quand rien n'existait encore. */
function posDefaut(P: Prepare, id: string, etroit = false): { x: number; y: number } {
  const n = P.noeud.get(id);
  const y = n?.genre === 'region' ? ligneRegion(P, id, etroit) : (P.centreY.get(id) ?? 0);
  if (!n) return { x: 0, y: 0 };
  if (n.parent === null) {
    const m = P.racines.length;
    return etroit && n.genre === 'region' ? { x: 0, y } : { x: (P.rangRacine.get(id)! - (m - 1) / 2) * 360, y };
  }
  const base = posDefaut(P, n.parent, etroit);
  const i = P.noeud.get(n.parent)!.enfants.indexOf(id);
  return { x: base.x + ((i % 3) - 1) * 170, y: n.genre === 'notion' ? y : y };
}

export function construire(P: Prepare, ouverts: ReadonlySet<string>, anciens: ReadonlyMap<string, Vis>, mesurer: (s: string) => number, etroit = false): Coupe {
  const noeuds: Vis[] = [];
  const parId = new Map<string, Vis>();
  const repDe = new Map<string, Vis>();

  const ouvert = (id: string) => {
    if (!ouverts.has(id)) return false;
    let p = P.parent.get(id) ?? null;
    while (p) {
      if (!ouverts.has(p)) return false;
      p = P.parent.get(p) ?? null;
    }
    return true;
  };

  const creer = (n: NoeudCarte, index: number) => {
    const chaine = ancetres(P, n.id);
    const racine = P.rangRacine.get(n.id) ?? 0;
    let w: number, h: number, cibleY: number;
    let dy = 0;
    if (n.genre === 'region') (w = h = R_REGION * 2), (cibleY = ligneRegion(P, n.id, etroit)); // côte à côte (ou en colonne si l'écran est étroit)
    else if (n.genre === 'theme') (w = h = R_THEME * 2), (cibleY = P.centreY.get(n.id) ?? 0);
    else {
      w = Math.max(96, mesurer(n.nom) + 30);
      h = HAUT_PILULE;
      const t = n.parent!;
      cibleY = (P.haut.get(t) ?? 0) + MARGE_THEME / 2 + (P.niveauLocal.get(n.id) ?? 0) * PAS_NIVEAU + PAS_NIVEAU / 2;
    }
    // Position : où il était ; sinon près de son ancêtre qui était visible ; sinon le centre de ses anciens membres.
    let pos: { x: number; y: number } | null = null;
    const a = anciens.get(n.id);
    if (a) pos = { x: a.x, y: a.y };
    if (!pos) {
      for (let i = chaine.length - 1; i >= 0 && !pos; i--) {
        const p = anciens.get(chaine[i]);
        if (p) pos = { x: p.x + (Math.random() - 0.5) * 30, y: p.y + (Math.random() - 0.5) * 30 };
      }
    }
    if (!pos && n.genre !== 'notion') {
      const m = [...anciens.values()].filter((v) => v.chaine.includes(n.id));
      if (m.length) pos = { x: m.reduce((s, v) => s + v.x, 0) / m.length, y: m.reduce((s, v) => s + v.y, 0) / m.length };
    }
    if (!pos) {
      const d = posDefaut(P, n.id, etroit);
      pos = { x: d.x + (Math.random() - 0.5) * 20, y: n.genre === 'notion' ? cibleY : d.y };
    }
    if (n.genre !== 'notion') dy = LIBELLE / 2;
    const v: Vis = { id: n.id, genre: n.genre, n, x: pos.x, y: pos.y, vx: 0, vy: 0, w, h, dy, cibleY, chaine, racine, index };
    noeuds.push(v);
    parId.set(n.id, v);
    return v;
  };

  let compteur = 0;
  const visiter = (id: string) => {
    const n = P.noeud.get(id)!;
    if (n.genre !== 'notion' && ouvert(id)) for (const c of n.enfants) visiter(c);
    else creer(n, compteur++);
  };
  for (const r of P.racines) visiter(r);

  for (const f of P.dom.noeuds.filter((n) => n.genre === 'notion')) {
    let rep: Vis | undefined;
    for (const a of ancetres(P, f.id)) {
      if (!ouvert(a)) {
        rep = parId.get(a);
        break;
      }
    }
    repDe.set(f.id, rep ?? parId.get(f.id)!);
  }

  // Liens
  const liens = new Map<string, Lien>();
  const ajouter = (source: Vis, target: Vis, genre: GenreLien, inf: number | null, extra: Partial<Lien> = {}) => {
    const cle = `${genre}|${source.id}>${target.id}`;
    const l = liens.get(cle);
    if (l) {
      l.n++;
      if (inf != null) l.inf.push(inf);
      if (extra.notes) l.notes.push(...extra.notes);
    } else liens.set(cle, { cle, source, target, genre, n: 1, inf: inf == null ? [] : [inf], notes: [], ...extra });
  };
  P.dom.raisonnements.forEach((r, i) => {
    const cible = repDe.get(r.conclusion);
    if (!cible) return;
    const prem = [...new Set(r.premisses.map((p) => repDe.get(p)).filter((v): v is Vis => !!v && v !== cible))];
    if (!prem.length) return;
    const simple = cible.genre === 'notion' && prem.every((p) => p.genre === 'notion');
    if (simple && prem.length > 1) {
      const j: Vis = {
        id: `⊕${i}`,
        genre: 'jonction',
        n: null,
        x: (cible.x + prem.reduce((s, p) => s + p.x, 0) / prem.length) / 2,
        y: (cible.y + prem.reduce((s, p) => s + p.y, 0) / prem.length) / 2,
        vx: 0,
        vy: 0,
        w: 16,
        h: 16,
        dy: 0,
        cibleY: cible.cibleY - PAS_NIVEAU / 2,
        chaine: cible.chaine,
        racine: cible.racine,
        index: compteur++
      };
      noeuds.push(j);
      parId.set(j.id, j);
      for (const p of prem) ajouter(p, j, 'ensemble', i);
      ajouter(j, cible, 'infere', i);
    } else for (const p of prem) ajouter(p, cible, simple ? 'infere' : 'agrege', i);
  });
  for (const c of P.dom.confusions) {
    const a = repDe.get(c.a);
    const b = repDe.get(c.b);
    if (!a || !b || a === b) continue;
    const [s, t] = a.id < b.id ? [a, b] : [b, a];
    ajouter(s, t, 'confusion', null, { notes: [c.note], a: c.a, b: c.b });
  }

  // Territoires : un par groupe réellement ouvert
  const territoires: Territoire[] = [];
  for (const n of P.dom.noeuds) {
    if (n.genre === 'notion' || !ouvert(n.id)) continue;
    const membres = noeuds.filter((v) => v.chaine.includes(n.id) && v.genre !== 'jonction');
    if (membres.length) territoires.push({ id: n.id, n, profondeur: ancetres(P, n.id).length, racine: P.rangRacine.get(n.id) ?? 0, membres });
  }
  territoires.sort((a, b) => a.profondeur - b.profondeur);

  return { noeuds, liens: [...liens.values()], parId, repDe, territoires };
}

/** Ce qu'un lien dit, en une phrase (infobulle). */
export function phrase(P: Prepare, l: Lien): string {
  const nom = (s: string) => P.noeud.get(s)?.nom ?? s;
  if (l.genre === 'confusion') return `Ne pas confondre : ${l.notes.join(' · ')}`;
  if (l.genre === 'agrege') {
    const c = l.n;
    return `${c} raisonnement${c > 1 ? 's' : ''} : ${l.source.n?.nom} sert à fonder ${l.target.n?.nom}.`;
  }
  if (l.genre === 'ensemble') return `Seule, cette notion ne suffit pas : elle agit avec les autres branches de ⊕.`;
  const i = l.inf[0];
  const r = P.dom.raisonnements[i];
  if (!r) return '';
  return `${r.premisses.map(nom).join(' + ')}  ⇒  ${nom(r.conclusion)}`;
}

/** Notion « porteuse fragile » : pas encore acquise et d'autres reposent dessus. */
export function porteuseFragile(P: Prepare, slug: string): boolean {
  const n = P.noeud.get(slug);
  if (!n || n.genre !== 'notion') return false;
  return (n.forge === 'fragile' || n.forge === 'neuve') && (P.consequences.get(slug)?.length ?? 0) > 0;
}

/** Enveloppe convexe arrondie (pour dessiner un territoire). */
export function enveloppe(membres: { x: number; y: number; w: number; h: number; dy?: number }[], marge: number): [number, number][] {
  const pts: [number, number][] = [];
  for (const m0 of membres) {
    const gen = m0.h; // médaillon : la boîte descend sous le disque
    const m = { x: m0.x, y: m0.y + (m0.dy ?? 0), w: m0.w, h: gen + (m0.dy ?? 0) * 2 };
    const a = m.w / 2 + marge;
    const b = m.h / 2 + marge;
    const d = marge * 0.72;
    const ax = m.w / 2 + d;
    const bx = m.h / 2 + d;
    pts.push([m.x - a, m.y], [m.x + a, m.y], [m.x, m.y - b], [m.x, m.y + b], [m.x - ax, m.y - bx], [m.x + ax, m.y - bx], [m.x - ax, m.y + bx], [m.x + ax, m.y + bx]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const croix = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const bas: [number, number][] = [];
  for (const p of pts) {
    while (bas.length >= 2 && croix(bas[bas.length - 2], bas[bas.length - 1], p) <= 0) bas.pop();
    bas.push(p);
  }
  const haut: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (haut.length >= 2 && croix(haut[haut.length - 2], haut[haut.length - 1], p) <= 0) haut.pop();
    haut.push(p);
  }
  bas.pop();
  haut.pop();
  return bas.concat(haut);
}

/**
 * Plan d'organisation verticale : chaque groupe (territoire ouvert, ou la carte entière) range ses enfants
 * en rangées, fondations en haut. Les forces sont RELATIVES au centre du groupe : rien ne dérive, et
 * l'ensemble garde la même forme que les groupes soient ouverts ou fermés.
 */
export interface EnfantPlan {
  niveau: number;
  membres: Vis[];
  feuille: boolean;
}
export interface GroupePlan {
  id: string;
  racine: boolean;
  membres: Vis[];
  enfants: EnfantPlan[];
  ecart: number; // espace entre deux rangées
}

/** Découpe chaque niveau en rangées d'au plus `max` éléments, pour que la carte reste compacte. */
function etager(items: EnfantPlan[], max: number): EnfantPlan[] {
  const niveaux = [...new Set(items.map((e) => e.niveau))].sort((a, b) => a - b);
  let rang = 0;
  const out: EnfantPlan[] = [];
  for (const n of niveaux) {
    const dans = items.filter((e) => e.niveau === n);
    for (let i = 0; i < dans.length; i += max) {
      for (const e of dans.slice(i, i + max)) out.push({ ...e, niveau: rang });
      rang++;
    }
  }
  return out;
}

export function planNiveaux(P: Prepare, c: Coupe, etroit = false): GroupePlan[] {
  const out: GroupePlan[] = [];
  const territoire = new Map(c.territoires.map((t) => [t.id, t]));
  // un enfant « groupe » : son médaillon s'il est fermé, ses membres s'il est ouvert
  const membresDe = (id: string): Vis[] => {
    const v = c.parId.get(id);
    if (v) return [v];
    return territoire.get(id)?.membres ?? [];
  };
  const regionsPresentes = P.racines.some((r) => P.noeud.get(r)?.genre === 'region');
  out.push({
    id: '',
    racine: true,
    membres: c.noeuds.filter((v) => v.genre !== 'jonction'),
    ecart: 90,
    enfants: etager(
      P.racines
        .map((r) => ({
          niveau: regionsPresentes ? (etroit ? (P.rangRacine.get(r) ?? 0) : 0) : (P.niveauTheme.get(r) ?? 0),
          membres: membresDe(r),
          feuille: false
        }))
        .filter((e) => e.membres.length),
      etroit ? 1 : regionsPresentes ? 3 : 4
    )
  });
  for (const t of c.territoires) {
    if (t.n.genre === 'region') {
      out.push({
        id: t.id,
        racine: false,
        membres: t.membres,
        ecart: 78,
        enfants: etager(t.n.enfants.map((id) => ({ niveau: P.niveauTheme.get(id) ?? 0, membres: membresDe(id), feuille: false })).filter((e) => e.membres.length), etroit ? 1 : 2)
      });
    } else {
      out.push({
        id: t.id,
        racine: false,
        membres: t.membres,
        ecart: PAS_NIVEAU - HAUT_PILULE,
        enfants: etager(t.n.enfants.map((id) => ({ niveau: P.niveauLocal.get(id) ?? 0, membres: membresDe(id), feuille: true })).filter((e) => e.membres.length), 2)
      });
    }
  }
  return out;
}
