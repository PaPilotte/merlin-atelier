<script module lang="ts">
  export type Filtre = 'tout' | 'dues' | 'porteuses' | 'pieges';
</script>

<script lang="ts">
  // La carte d'un royaume (un domaine) : régions → thèmes → notions, sur un seul canevas.
  //
  // Niveaux de détail : un groupe fermé est un médaillon ; zoomer dessus (ou cliquer) l'ouvre et en montre les
  // enfants, dans un territoire coloré. Les fondations sont en haut, leurs conséquences en bas.
  // Trois sortes de liens, qui ne se ressemblent pas : flèche pleine (fonde), jonction ⊕ (agit avec les autres),
  // pointillés « ≠ » (ne pas confondre). Entre deux médaillons, les raisonnements se fondent en un trait compté.
  //
  // Performance : tout se dessine sur un canvas, seulement quand quelque chose bouge ; la simulation ne
  // contient que ce qui est visible (≈ 10 à 90 éléments) et s'endort d'elle-même ; les largeurs de texte sont en cache.
  import { onMount, untrack } from 'svelte';
  import { forceSimulation, forceLink, forceManyBody, forceY, forceX, type Simulation } from 'd3-force';
  import type { DomaineCarte } from '#lib/shared/types.ts';
  import {
    construire,
    enveloppe,
    lignee as calculerLignee,
    ouvrirPour,
    phrase,
    planNiveaux,
    porteuseFragile,
    preparer,
    R_REGION,
    R_THEME,
    type Coupe,
    type GroupePlan,
    type Lien,
    type Prepare,
    type Territoire,
    type Vis
  } from '#lib/client/royaume.ts';

  type Info = { x: number; y: number; titre: string; texte: string; genre: string } | null;

  let {
    domaine,
    selection = $bindable<string | null>(null),
    filtre = 'tout',
    surOuvrir,
    surInfo
  }: {
    domaine: DomaineCarte;
    selection?: string | null;
    filtre?: Filtre;
    surOuvrir?: (slug: string) => void;
    surInfo?: (i: Info) => void;
  } = $props();

  let canvas: HTMLCanvasElement;
  let boite: HTMLDivElement;

  // ── état du dessin (volontairement hors réactivité : on dessine à la main) ───────────
  let P: Prepare;
  let plan: GroupePlan[] = [];
  let coupe: Coupe = { noeuds: [], liens: [], parId: new Map(), repDe: new Map(), territoires: [] };
  let sim: Simulation<Vis, undefined> | null = null;
  const epingles = new Set<string>(); // groupes ouverts à la main
  let auto = new Set<string>(); // groupes ouverts par le zoom
  const refuses = new Set<string>(); // groupes que Pat a refermés : le zoom ne les rouvre pas
  let vue = { x: 0, y: 0, k: 1 };
    let cam: { x: number; y: number; k: number; fin: number } | null = null;
  let suivre: { id: string; jusque: number } | null = null;
  let raf = 0;
  let sale = true;
  let couleurs: Record<string, string> = {};
  let largeurs = new Map<string, number>();
  let titres: { id: string; x: number; y: number; w: number; h: number }[] = [];
  let survol: string | null = null; // id d'un Vis
  let survolLien: Lien | null = null;
  let lumiere = { amont: new Set<string>(), aval: new Set<string>(), actif: false, groupe: false };
  let cadre = false;
  let boiteW = 0;
  let boiteH = 0;
  let hsl: { h: number; s: number; l: number } = { h: 170, s: 45, l: 40 };
  let sombre = false;
  const mesure = { dessin: 0, sim: 0, images: 0 }; // moyennes mobiles, pour la sonde de développement

  const maintenant = () => performance.now();

  // ── couleurs ────────────────────────────────────────────────────────────────────
  function hexVersHsl(hex: string) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return { h: 25, s: 55, l: 40 };
    const n = parseInt(m[1], 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    const d = mx - mn;
    let h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: s * 100, l: l * 100 };
  }
  /** Teinte d'une famille (un groupe racine) : même cours, mais chaque région a sa couleur. */
  const teinte = (racine: number, a = 1, dl = 0) => {
    const h = (hsl.h + racine * 38) % 360;
    const l = Math.max(28, Math.min(sombre ? 72 : 52, (sombre ? Math.max(hsl.l, 58) : hsl.l) + dl));
    return `hsla(${h.toFixed(0)}, ${hsl.s.toFixed(0)}%, ${l.toFixed(0)}%, ${a})`;
  };

  function lireCouleurs() {
    const s = getComputedStyle(document.documentElement);
    const v = (n: string) => s.getPropertyValue(n).trim();
    sombre = document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    couleurs = {
      neuve: v('--f-neuve'),
      fragile: v('--f-fragile'),
      solide: v('--f-solide'),
      'maîtrisée': v('--f-maitrisee'),
      neuveDoux: v('--f-neuve-doux'),
      fragileDoux: v('--f-fragile-doux'),
      solideDoux: v('--f-solide-doux'),
      'maîtriséeDoux': v('--f-maitrisee-doux'),
      encre: v('--encre'),
      encre2: v('--encre-2'),
      encre3: v('--encre-3'),
      bord: v('--bord'),
      bordFort: v('--bord-fort'),
      surface: v('--surface'),
      surface2: v('--surface-2'),
      fond: v('--fond'),
      accent: v('--accent'),
      or: v('--or'),
      police: v('--police') || 'serif',
      titre: v('--police-titre') || 'serif'
    };
    hsl = hexVersHsl(domaine.couleur || '#2f7d78');
    largeurs = new Map();
    sale = true;
    reveiller();
  }

  function mesurer(s: string): number {
    const c = largeurs.get(s);
    if (c != null) return c;
    const ctx = canvas?.getContext('2d');
    let w = s.length * 7.4;
    if (ctx) {
      ctx.font = `500 13.5px ${couleurs.police}`;
      w = ctx.measureText(s).width;
    }
    largeurs.set(s, w);
    return w;
  }

  // ── construction de la coupe visible ────────────────────────────────────────────
  const ouverts = () => new Set([...epingles, ...auto]);

  function reconstruire(reveil = 0.6) {
    const anciens = coupe.parId;
    coupe = construire(P, ouverts(), anciens, mesurer, boiteW < 560);
    plan = planNiveaux(P, coupe, boiteW < 560);
    demarrerSimulation(reveil);
    calculerLumiere();
  }

  function demarrerSimulation(reveil: number) {
    sim?.stop();
    const noeuds = coupe.noeuds;
    // Les jonctions ⊕ restent collées à leurs prémisses et à leur conclusion (dans les deux axes) ; tous les
    // autres liens ne tirent qu'horizontalement : le sens vertical appartient aux rangées (fondations en haut).
    const collés = coupe.liens.filter((l) => l.genre === 'ensemble' || l.source.genre === 'jonction').map((l) => ({ source: l.source, target: l.target, genre: l.genre }));
    liensX = coupe.liens.filter((l) => !(l.genre === 'ensemble' || l.source.genre === 'jonction'));
    sim = forceSimulation<Vis>(noeuds)
      .stop()
      .alphaDecay(0.035)
      .velocityDecay(0.42)
      .force(
        'jonctions',
        forceLink<Vis, { source: Vis; target: Vis; genre: string }>(collés)
          .id((d) => d.id)
          .distance(44)
          .strength(0.7)
      )
      .force('liens', forceLiensX)
      .force('charge', forceManyBody<Vis>().strength((d) => (d.genre === 'region' ? -700 : d.genre === 'theme' ? -320 : d.genre === 'jonction' ? -20 : -120)).distanceMax(520).theta(1))
      .force('niveaux', forceNiveaux)
      .force('y', forceY<Vis>(0).strength(0.004))
      .force('x', forceX<Vis>(0).strength((d) => (d.genre === 'notion' ? 0.012 : 0.035)))
      .force('territoires', forceTerritoires)
      .force('rect', forceRectangles);
    sim.alpha(reveil);
    sale = true;
    reveiller();
  }

  // Les notions reliées se rapprochent en largeur ; une confusion (≠) les garde seulement « dans le même coin ».
  let liensX: Lien[] = [];
  function forceLiensX(alpha: number) {
    for (const l of liensX) {
      const k = (l.genre === 'confusion' ? 0.012 : l.genre === 'agrege' ? 0.01 : 0.05) * alpha;
      const dx = (l.target.x - l.source.x) * k;
      l.source.vx += dx;
      l.target.vx -= dx;
      if (l.genre === 'confusion') {
        const dy = (l.target.y - l.source.y) * k * 0.5;
        l.source.vy += dy;
        l.target.vy -= dy;
      }
    }
  }

  // Rangées : chaque groupe range ses enfants par niveau de raisonnement, fondations en haut, autour de son centre.
  function forceNiveaux(alpha: number) {
    for (const g of plan) {
      if (g.enfants.length < 2) continue;
      // boîte verticale de chaque enfant
      const boites = g.enfants.map((e) => {
        let y0 = Infinity, y1 = -Infinity;
        for (const v of e.membres) {
          y0 = Math.min(y0, v.y - v.h / 2);
          y1 = Math.max(y1, v.y + v.h / 2 + v.dy * 2);
        }
        return { e, y0, y1, h: Math.max(30, y1 - y0), c: (y0 + y1) / 2 };
      });
      const niveaux = [...new Set(boites.map((b) => b.e.niveau))].sort((a, b) => a - b);
      const hauteur = new Map(niveaux.map((n) => [n, Math.max(...boites.filter((b) => b.e.niveau === n).map((b) => b.h))]));
      let total = 0;
      for (const n of niveaux) total += hauteur.get(n)! + g.ecart;
      total -= g.ecart;
      let cy = 0;
      if (!g.racine) {
        let somme = 0;
        for (const b of boites) somme += b.c;
        cy = somme / boites.length;
      }
      let haut = cy - total / 2;
      const centre = new Map<number, number>();
      for (const n of niveaux) {
        centre.set(n, haut + hauteur.get(n)! / 2);
        haut += hauteur.get(n)! + g.ecart;
      }
      // le centre d'un groupe n'est pas tiré : on ne corrige que les écarts relatifs
      let decalage = 0;
      if (!g.racine) {
        let moyenne = 0;
        for (const b of boites) moyenne += centre.get(b.e.niveau)! - b.c;
        decalage = moyenne / boites.length;
      }
      for (const b of boites) {
        const delta = centre.get(b.e.niveau)! - b.c - decalage;
        const f = delta * alpha * 0.32;
        for (const v of b.e.membres) v.vy += f;
      }
    }
  }

  // Cohésion horizontale d'un territoire, et séparation de territoires frères (qui ne doivent pas se recouvrir).
  function forceTerritoires(alpha: number) {
    for (const t of coupe.territoires) {
      const m = t.membres;
      if (m.length < 2) continue;
      let cx = 0;
      for (const v of m) cx += v.x;
      cx /= m.length;
      const k = (t.profondeur === 0 ? 0.05 : 0.04) * alpha;
      for (const v of m) v.vx += (cx - v.x) * k;
    }
    // groupes frères : territoires ouverts ou médaillons fermés, par parent
    const groupes = new Map<string, { membres: Vis[]; pad: number }[]>();
    const ajout = (parent: string, membres: Vis[], pad: number) => (groupes.get(parent) ?? groupes.set(parent, []).get(parent)!).push({ membres, pad });
    for (const t of coupe.territoires) ajout(t.n.parent ?? '', t.membres, t.profondeur === 0 ? 46 : 34);
    for (const v of coupe.noeuds) if (v.genre === 'region' || v.genre === 'theme') ajout(v.n!.parent ?? '', [v], 16);
    for (const fr of groupes.values()) {
      if (fr.length < 2) continue;
      const boites = fr.map((g) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const v of g.membres) {
          x0 = Math.min(x0, v.x - v.w / 2); x1 = Math.max(x1, v.x + v.w / 2);
          y0 = Math.min(y0, v.y - v.h / 2); y1 = Math.max(y1, v.y + v.h / 2 + v.dy * 2);
        }
        return { x0: x0 - g.pad, x1: x1 + g.pad, y0: y0 - g.pad, y1: y1 + g.pad, g };
      });
      for (let i = 0; i < boites.length; i++)
        for (let j = i + 1; j < boites.length; j++) {
          const a = boites[i], b = boites[j];
          const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
          const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          if (ox <= 0 || oy <= 0) continue;
          const horizontal = ox < oy * 1.4;
          const sens = horizontal ? Math.sign((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) || 1 : Math.sign((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) || 1;
          const d = Math.min(5, (horizontal ? ox : oy) * 0.05) * Math.min(1, alpha * 3 + 0.15);
          for (const v of a.g.membres) horizontal ? (v.vx += sens * d) : (v.vy += sens * d);
          for (const v of b.g.membres) horizontal ? (v.vx -= sens * d) : (v.vy -= sens * d);
        }
    }
  }

  // Les rectangles (pilules, médaillons) ne se chevauchent pas.
  function forceRectangles() {
    const n = coupe.noeuds;
    for (let i = 0; i < n.length; i++) {
      const a = n[i];
      for (let j = i + 1; j < n.length; j++) {
        const b = n[j];
        const aw = a.dy ? Math.max(a.w, 170) : a.w;
        const bw = b.dy ? Math.max(b.w, 170) : b.w;
        const ah = a.h + a.dy * 2;
        const bh = b.h + b.dy * 2;
        const groupes = a.dy && b.dy;
        const ecartX = (aw + bw) / 2 + (groupes ? 70 : 14);
        const ecartY = (ah + bh) / 2 + 12;
        const dx = b.x - a.x;
        const dy = b.y + b.dy - (a.y + a.dy);
        const ox = ecartX - Math.abs(dx);
        const oy = ecartY - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        if (ox < oy) {
          const p = Math.min(6, ox / 2) * (dx >= 0 ? 1 : -1) * 0.5;
          b.vx += p; a.vx -= p;
        } else {
          const p = Math.min(6, oy / 2) * (dy >= 0 ? 1 : -1) * 0.5;
          b.vy += p; a.vy -= p;
        }
      }
    }
  }

  // ── la boucle ─────────────────────────────────────────────────────────────────
  function reveiller() {
    if (!raf) raf = requestAnimationFrame(boucle);
  }

  function boucle() {
    raf = 0;
    if (!canvas) return;
    let vivant = false;
    if (sim && sim.alpha() > sim.alphaMin()) {
      const t0 = maintenant();
      do sim.tick();
      while (sim.alpha() > sim.alphaMin() && maintenant() - t0 < 4);
      mesure.sim = mesure.sim * 0.9 + (maintenant() - t0) * 0.1;
      vivant = true;
      sale = true;
    }
    if (suivre) {
      const t = coupe.territoires.find((x) => x.id === suivre!.id);
      const v = coupe.parId.get(suivre.id);
      // une notion : on cadre aussi ses voisines directes, pour garder le contexte
      const voisines = v && v.genre === 'notion' && boiteW >= 700 ? [...(P.prerequis.get(v.id) ?? []), ...(P.consequences.get(v.id) ?? [])].map((s) => coupe.repDe.get(s)).filter((x): x is Vis => !!x && x.genre === 'notion') : [];
      const cible = t ? cadrer(t.membres, 90) : v ? cadrer([v, ...voisines], boiteW < 700 ? 60 : 110) : null;
      if (cible) cam = { ...cible, fin: maintenant() + 400 };
      if (maintenant() > suivre.jusque) suivre = null;
    }
    if (cam) {
      const f = 0.16;
      vue.x += (cam.x - vue.x) * f;
      vue.y += (cam.y - vue.y) * f;
      vue.k *= Math.pow(cam.k / vue.k, f);
      if (Math.abs(cam.x - vue.x) < 0.4 && Math.abs(cam.y - vue.y) < 0.4 && Math.abs(cam.k / vue.k - 1) < 0.002 && !suivre) {
        vue = { x: cam.x, y: cam.y, k: cam.k };
        cam = null;
        ajusterNiveau();
      }
      sale = true;
      vivant = true;
    }
    if (sale) {
      sale = false;
      const t1 = maintenant();
      dessiner();
      mesure.dessin = mesure.dessin * 0.9 + (maintenant() - t1) * 0.1;
      mesure.images++;
    }
    if (vivant || sale) raf = requestAnimationFrame(boucle);
  }

  // ── caméra ───────────────────────────────────────────────────────────────────
  // Sur téléphone, la feuille de détail recouvre le bas de la carte : on cadre dans la partie restée visible.
  const masque = () => (boiteW < 700 && selection ? Math.round(boiteH * 0.52) : 0);
  function cadrer(vs: { x: number; y: number; w: number; h: number; dy?: number }[], marge = 60) {
    if (!vs.length || !boiteW) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const v of vs) {
      x0 = Math.min(x0, v.x - v.w / 2); x1 = Math.max(x1, v.x + v.w / 2);
      y0 = Math.min(y0, v.y - v.h / 2); y1 = Math.max(y1, v.y + v.h / 2 + (v.dy ?? 0) * 2);
    }
    // les libellés des médaillons pendent sous les disques : on leur garde de la place
    const bas = 58;
    const cache = masque();
    const dispo = boiteH - cache;
    const kMax = vs.length === 1 && vs[0].h < 60 && boiteW < 700 ? 1.15 : 1.35;
    const k = Math.max(0.18, Math.min(kMax, Math.min((boiteW - 2 * marge) / Math.max(1, x1 - x0), (dispo - 2 * marge - bas) / Math.max(1, y1 - y0))));
    // le centre de la zone visible, pas celui du canevas
    return { x: -((x0 + x1) / 2) * k, y: -((y0 + y1) / 2) * k - bas / 2 + 6 - cache / 2, k };
  }

  export function centrer(animer = true) {
    const c = cadrer(coupe.noeuds.filter((v) => v.genre !== 'jonction'), 70);
    if (!c) return;
    suivre = null;
    if (animer) cam = { ...c, fin: maintenant() + 500 };
    else vue = { x: c.x, y: c.y, k: c.k };
    reveiller();
  }

  /** Va voir un groupe ou une notion : ouvre ce qu'il faut, puis s'y rend. */
  export function viser(id: string) {
    if (!P?.noeud.has(id)) return;
    const n = P.noeud.get(id)!;
    const chaine = ouvrirPour(P, id, new Set());
    for (const a of chaine) epingles.add(a);
    if (n.genre !== 'notion') epingles.add(id);
    reconstruire(0.9);
    suivre = { id: n.genre === 'notion' ? id : id, jusque: maintenant() + 1400 };
    reveiller();
  }

  // Niveaux de détail : zoomer ouvre les groupes visibles, dézoomer les referme.
  // Un médaillon s'ouvre quand son disque dépasse une certaine taille à l'écran (≈ 110 px de rayon pour une
  // région, 90 px pour un thème), et se referme quand il retombe sous les deux tiers de ce seuil.
  const seuilOuvrir = (genre: string) => (genre === 'region' ? 112 : 92);
  function ajusterNiveau() {
    if (!P || !boiteW) return;
    const k = vue.k;
    let change = false;
    const visible = (x: number, y: number) => {
      const sx = x * k + vue.x + boiteW / 2;
      const sy = y * k + vue.y + boiteH / 2;
      return sx > 0 && sx < boiteW && sy > 0 && sy < boiteH;
    };
    const rayon = (genre: string) => (genre === 'region' ? R_REGION : R_THEME);
    for (const id of [...refuses]) {
      const g = P.noeud.get(id)!.genre;
      if (rayon(g) * k < seuilOuvrir(g) * 0.66) refuses.delete(id);
    }
    for (const v of coupe.noeuds) {
      if (v.genre !== 'region' && v.genre !== 'theme') continue;
      if (rayon(v.genre) * k >= seuilOuvrir(v.genre) && visible(v.x, v.y) && !refuses.has(v.id) && !epingles.has(v.id)) (auto.add(v.id), (change = true));
    }
    for (const t of coupe.territoires) {
      if (!auto.has(t.id)) continue;
      if (rayon(t.n.genre) * k < seuilOuvrir(t.n.genre) * 0.66) {
        auto.delete(t.id);
        for (const a of [...auto]) if (ancetresDe(a).includes(t.id)) auto.delete(a);
        change = true;
      }
    }
    if (change) reconstruire(0.55);
  }
  const ancetresDe = (id: string) => {
    const c: string[] = [];
    let p = P.parent.get(id) ?? null;
    while (p) { c.push(p); p = P.parent.get(p) ?? null; }
    return c;
  };

  // ── clair-obscur : la lignée de la sélection ou du survol ─────────────────────
  function calculerLumiere() {
    const id = survol && coupe.parId.get(survol)?.genre === 'notion' ? survol : selection && P?.noeud.get(selection)?.genre === 'notion' ? selection : null;
    lumiere = { amont: new Set(), aval: new Set(), actif: false, groupe: false };
    if (id) {
      const l = calculerLignee(P, id);
      lumiere = { amont: new Set([...l.amont, id]), aval: new Set([...l.aval, id]), actif: true, groupe: false };
    } else if (selection && P?.noeud.has(selection)) {
      // un groupe : tout ce qui le compose est « allumé »
      const sel = selection;
      const dedans = domaine.noeuds.filter((n) => n.genre === 'notion' && ancetresDe(n.id).includes(sel)).map((n) => n.id);
      lumiere = { amont: new Set(dedans), aval: new Set(dedans), actif: true, groupe: true };
    }
    sale = true;
  }

  const feuillesDe = (v: Vis): string[] => (v.genre === 'notion' ? [v.id] : v.genre === 'jonction' ? [] : domaine.noeuds.filter((n) => n.genre === 'notion' && n.parent !== null && (n.parent === v.id || ancetresDe(n.id).includes(v.id))).map((n) => n.id));

  function allume(v: Vis): boolean {
    if (!lumiere.actif) return true;
    if (v.genre === 'jonction') return true;
    return feuillesDe(v).some((s) => lumiere.amont.has(s) || lumiere.aval.has(s));
  }
  function passeFiltre(v: Vis): boolean {
    if (filtre === 'tout') return true;
    const n = v.n;
    if (!n) return true;
    const feuilles = n.genre === 'notion' ? [n] : domaine.noeuds.filter((x) => x.genre === 'notion' && ancetresDe(x.id).includes(n.id));
    return feuilles.some((f) => (filtre === 'dues' ? f.due : filtre === 'pieges' ? f.pieges > 0 : porteuseFragile(P, f.id)));
  }
  function lienAllume(l: Lien): 'amont' | 'aval' | null {
    if (!lumiere.actif || l.genre === 'confusion') return null;
    if (lumiere.groupe) {
      return l.inf.some((i) => {
        const r = P.dom.raisonnements[i];
        return lumiere.amont.has(r.conclusion) && r.premisses.every((p) => lumiere.amont.has(p));
      })
        ? 'aval'
        : null;
    }
    for (const i of l.inf) {
      const r = P.dom.raisonnements[i];
      if (lumiere.amont.has(r.conclusion) && r.premisses.every((p) => lumiere.amont.has(p))) return 'amont';
      if (lumiere.aval.has(r.conclusion) && r.premisses.some((p) => lumiere.aval.has(p))) return 'aval';
    }
    return null;
  }

  // ── dessin ───────────────────────────────────────────────────────────────────
  const forgeCouleur = (f: string) => couleurs[f] || couleurs.encre3;
  const forgeDoux = (f: string) => couleurs[f + 'Doux'] || couleurs.surface2;

  function lisse(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
    const n = pts.length;
    if (n < 3) return;
    const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const m = mid(pts[i], pts[(i + 1) % n]);
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
    }
    ctx.closePath();
  }

  /** Point de sortie d'un trait sur le bord d'un élément. */
  function bord(v: Vis, vers: { x: number; y: number }, marge = 3): [number, number] {
    const dx = vers.x - v.x;
    const dy = vers.y - v.y;
    const d = Math.hypot(dx, dy) || 1;
    if (v.genre === 'region' || v.genre === 'theme') {
      const r = v.w / 2 + marge + (v.n ? 8 : 0);
      return [v.x + (dx / d) * r, v.y + (dy / d) * r];
    }
    const hw = v.w / 2 + marge;
    const hh = v.h / 2 + marge;
    const t = Math.min(hw / (Math.abs(dx) || 1e-6), hh / (Math.abs(dy) || 1e-6));
    return [v.x + dx * Math.min(t, 1), v.y + dy * Math.min(t, 1)];
  }

  type Courbe = { p0: [number, number]; c: [number, number]; p1: [number, number] };
  let courbes = new Map<Lien, Courbe>();
  const courbeDe = (l: Lien) => courbes.get(l) ?? courbe(l);

  function courbe(l: Lien): Courbe {
    const a = l.source, b = l.target;
    const p0 = bord(a, b);
    const p1 = bord(b, a, l.genre === 'ensemble' ? 1 : 5);
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
    const d = Math.hypot(dx, dy) || 1;
    const fabrique = (bomb: number): Courbe => ({ p0, c: [mx - (dy / d) * bomb, my + (dx / d) * bomb], p1 });
    if (l.genre === 'ensemble') return fabrique(0);
    // Le trait s'écarte du côté où il ne traverse aucun autre élément (et garde ce côté tant qu'il est libre).
    const base = Math.min(70, d * 0.14);
    const sens = (a.index + b.index) % 2 ? 1 : -1;
    const essais = [sens * base, -sens * base, sens * base * 2.4, -sens * base * 2.4, sens * base * 4, -sens * base * 4, sens * 250, -sens * 250, sens * 340, -sens * 340, sens * 460, -sens * 460];
    const libre = (c: Courbe) => {
      for (const o of coupe.noeuds) {
        if (o === a || o === b || o.genre === 'jonction') continue;
        const w = (o.dy ? Math.max(o.w, 170) : o.w) / 2 + 8;
        const h = (o.h + o.dy * 2) / 2 + 8;
        const cy = o.y + o.dy;
        for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
          const u = 1 - t;
          const x = u * u * c.p0[0] + 2 * u * t * c.c[0] + t * t * c.p1[0];
          const y = u * u * c.p0[1] + 2 * u * t * c.c[1] + t * t * c.p1[1];
          if (Math.abs(x - o.x) < w && Math.abs(y - cy) < h) return false;
        }
      }
      return true;
    };
    if (l.bomb != null) {
      const c = fabrique(l.bomb);
      if (libre(c)) return c;
    }
    for (const e of essais) {
      const c = fabrique(e);
      if (libre(c)) {
        l.bomb = e;
        return c;
      }
    }
    l.bomb = essais[0];
    return fabrique(essais[0]);
  }
  const pointCourbe = (c: Courbe, t: number): [number, number] => {
    const u = 1 - t;
    return [u * u * c.p0[0] + 2 * u * t * c.c[0] + t * t * c.p1[0], u * u * c.p0[1] + 2 * u * t * c.c[1] + t * t * c.p1[1]];
  };

  function fleche(ctx: CanvasRenderingContext2D, c: Courbe, taille: number) {
    const ang = Math.atan2(c.p1[1] - c.c[1], c.p1[0] - c.c[0]);
    ctx.beginPath();
    ctx.moveTo(c.p1[0], c.p1[1]);
    ctx.lineTo(c.p1[0] - taille * Math.cos(ang - 0.42), c.p1[1] - taille * Math.sin(ang - 0.42));
    ctx.lineTo(c.p1[0] - taille * 0.72 * Math.cos(ang), c.p1[1] - taille * 0.72 * Math.sin(ang));
    ctx.lineTo(c.p1[0] - taille * Math.cos(ang + 0.42), c.p1[1] - taille * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
  }

  function dessiner() {
    if (!canvas || !boiteW) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = boiteW, H = boiteH;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    }
    const ctx = canvas.getContext('2d')!;
    const k = vue.k;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const sx = (x: number) => x * k + vue.x + W / 2;
    const sy = (y: number) => y * k + vue.y + H / 2;
    titres = [];
    courbes = new Map(coupe.liens.map((l) => [l, courbe(l)]));

    // filigrane : l'emblème du royaume, immense et à peine visible, comme un sceau sur le parchemin
    if (domaine.embleme) {
      ctx.save();
      ctx.globalAlpha = sombre ? 0.07 : 0.085;
      ctx.fillStyle = teinte(0, 1, 0);
      ctx.font = `400 ${Math.min(W, H) * 0.78}px ${couleurs.titre}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(domaine.embleme, W * 0.5 + vue.x * 0.08, H * 0.52 + vue.y * 0.08);
      ctx.restore();
    }

    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (vue.x + W / 2), dpr * (vue.y + H / 2));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 1. territoires
    for (const t of coupe.territoires) {
      const hull = enveloppe(t.membres, t.profondeur === 0 ? 46 : 32);
      if (hull.length < 3) continue;
      const faible = lumiere.actif && !t.membres.some(allume);
      ctx.globalAlpha = faible ? 0.35 : 1;
      ctx.beginPath();
      lisse(ctx, hull);
      ctx.fillStyle = teinte(t.racine, t.profondeur === 0 ? (sombre ? 0.1 : 0.1) : sombre ? 0.1 : 0.12, t.profondeur === 0 ? 0 : 6);
      ctx.fill();
      ctx.lineWidth = (t.profondeur === 0 ? 2 : 1.4) / k;
      ctx.setLineDash(t.profondeur === 0 ? [] : [7 / k, 6 / k]);
      ctx.strokeStyle = teinte(t.racine, t.profondeur === 0 ? 0.5 : 0.55, -4);
      ctx.stroke();
      ctx.setLineDash([]);
      // titre : en haut du territoire, en coordonnées d'écran (net à toute échelle)
      let top = Infinity, gauche = Infinity;
      for (const [x, y] of hull) (top = Math.min(top, y), (gauche = Math.min(gauche, x)));
      titres.push({ id: t.id, x: gauche + 14, y: top + (t.profondeur === 0 ? 22 : 18), w: 0, h: 0 });
    }
    ctx.globalAlpha = 1;

    // 2. liens (regroupés par style : peu de changements d'état du canvas)
    const surDesVis = (l: Lien) => allume(l.source) && allume(l.target);
    const groupesLiens: Record<string, Lien[]> = { normal: [], faible: [], amont: [], aval: [], confusion: [], ensemble: [] };
    for (const l of coupe.liens) {
      const lit = lienAllume(l);
      if (l.genre === 'confusion') groupesLiens.confusion.push(l);
      else if (lit === 'amont') groupesLiens.amont.push(l);
      else if (lit === 'aval') groupesLiens.aval.push(l);
      else if (lumiere.actif && !surDesVis(l)) groupesLiens.faible.push(l);
      else if (l.genre === 'ensemble') groupesLiens.ensemble.push(l);
      else groupesLiens.normal.push(l);
    }
    const tracer = (ls: Lien[], couleur: string, ep: number, alpha: number, tirets: number[] = [], fleches = true) => {
      if (!ls.length) return;
      ctx.strokeStyle = couleur;
      ctx.fillStyle = couleur;
      ctx.globalAlpha = alpha;
      ctx.setLineDash(tirets.map((x) => x / k));
      for (const l of ls) {
        const c = courbeDe(l);
        ctx.lineWidth = (l.genre === 'agrege' ? ep + Math.min(6, Math.sqrt(l.n) * 1.3) : ep) / k * (k < 1 ? Math.max(0.8, k) : 1);
        ctx.beginPath();
        ctx.moveTo(c.p0[0], c.p0[1]);
        ctx.quadraticCurveTo(c.c[0], c.c[1], c.p1[0], c.p1[1]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (fleches) {
        for (const l of ls) if (l.genre !== 'ensemble') fleche(ctx, courbeDe(l), (l.genre === 'agrege' ? 13 + Math.min(7, l.n) : 10) / Math.max(k, 0.55));
      }
      ctx.globalAlpha = 1;
    };
    tracer(groupesLiens.faible, couleurs.bordFort, 1.2, 0.18);
    tracer(groupesLiens.ensemble, couleurs.encre3, 1.5, 0.75, [], false);
    tracer(groupesLiens.normal, couleurs.encre3, 1.7, 0.78);
    tracer(groupesLiens.amont, couleurs.or, 2.4, 0.95);
    tracer(groupesLiens.aval, couleurs.accent, 2.2, 0.85);
    tracer(groupesLiens.confusion, couleurs.fragile, 1.6, 0.85, [5, 5], false);

    // pastilles de décompte (traits fondus) et « ≠ » sur les confusions
    const pastilles: { x: number; y: number; t: string; c: string }[] = [];
    for (const l of coupe.liens) {
      if (l.genre !== 'confusion' && !(l.genre === 'agrege' && l.n > 1)) continue;
      // un badge sur un trait trop court cacherait les éléments qu'il relie
      const c = courbeDe(l);
      if (Math.hypot(c.p1[0] - c.p0[0], c.p1[1] - c.p0[1]) * k < 64) continue;
      const [x, y] = pointCourbe(c, 0.5);
      if (l.genre === 'agrege') pastilles.push({ x, y, t: '×' + l.n, c: couleurs.encre2 });
      else pastilles.push({ x, y, t: '≠', c: couleurs.fragile });
    }

    // 3. éléments
    const ordre = [...coupe.noeuds].sort((a, b) => (a.genre === 'jonction' ? 1 : 0) - (b.genre === 'jonction' ? 1 : 0));
    for (const v of ordre) {
      const lit = allume(v) && passeFiltre(v);
      ctx.globalAlpha = lit ? 1 : 0.2;
      if (v.genre === 'jonction') jonction(ctx, v);
      else if (v.genre === 'notion') pilule(ctx, v, k);
      else medaillon(ctx, v);
    }
    ctx.globalAlpha = 1;

    // pastilles
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of pastilles) {
      const X = sx(p.x), Y = sy(p.y);
      ctx.font = `700 ${p.t === '≠' ? 13 : 11}px ${couleurs.police}`;
      const w = Math.max(16, ctx.measureText(p.t).width + 10);
      ctx.fillStyle = couleurs.surface;
      ctx.strokeStyle = p.c;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(X - w / 2, Y - 9, w, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.c;
      ctx.fillText(p.t, X, Y + 0.5);
    }

    // 4. étiquettes en coordonnées d'écran
    for (const t of titres) {
      const terr = coupe.territoires.find((x) => x.id === t.id)!;
      const X = sx(t.x), Y = sy(t.y);
      const prof = terr.profondeur;
      const taille = Math.max(prof === 0 ? 14 : 12, Math.min(prof === 0 ? 24 : 19, (prof === 0 ? 17 : 14) * Math.pow(k, 0.55)));
      ctx.font = `${prof === 0 ? 400 : 400} ${taille}px ${couleurs.titre}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const emb = terr.n.embleme ? terr.n.embleme + '  ' : '';
      const texte = emb + terr.n.titre;
      const w = ctx.measureText(texte).width;
      ctx.globalAlpha = lumiere.actif && !terr.membres.some(allume) ? 0.3 : 1;
      ctx.fillStyle = teinte(terr.racine, 1, sombre ? 12 : -10);
      ctx.fillText(texte, X, Y);
      if (prof > 0 && k > 0.9) {
        ctx.font = `italic 500 ${Math.max(10.5, taille * 0.62)}px ${couleurs.police}`;
        ctx.fillStyle = couleurs.encre3;
        const n = terr.membres.length;
        ctx.fillText(`${n} notion${n > 1 ? 's' : ''}`, X + w + 10, Y);
      }
      ctx.globalAlpha = 1;
      t.w = w + 16;
      t.h = taille + 10;
      t.x = X - 6;
      t.y = Y - taille;
    }
    // libellés des médaillons fermés
    for (const v of coupe.noeuds) {
      if (v.genre !== 'region' && v.genre !== 'theme') continue;
      const lit = allume(v) && passeFiltre(v);
      ctx.globalAlpha = lit ? 1 : 0.25;
      const r = v.w / 2;
      const X = sx(v.x), Y = sy(v.y + r + 14);
      const taille = Math.max(12.5, Math.min(21, (v.genre === 'region' ? 17 : 14.5) * Math.pow(k, 0.5)));
      ctx.font = `400 ${taille}px ${couleurs.titre}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      lignesCentrees(ctx, v.n!.titre, X, Y + taille * 0.8, Math.max(120, r * 2.4 * k), taille * 1.12, couleurs.encre);
      const n = v.n!.enfants.length;
      const sous = v.genre === 'region' ? `${n} thème${n > 1 ? 's' : ''}` : `${n} notion${n > 1 ? 's' : ''}`;
      ctx.font = `italic 500 ${Math.max(10.5, taille * 0.66)}px ${couleurs.police}`;
      ctx.fillStyle = couleurs.encre3;
      ctx.fillText(sous, X, Y + taille * 0.8 + taille * 1.12 * nbLignes(ctx, v.n!.titre, taille, Math.max(120, r * 2.4 * k)) + 3);
    }
    ctx.globalAlpha = 1;
  }

  function nbLignes(ctx: CanvasRenderingContext2D, texte: string, taille: number, max: number): number {
    ctx.font = `400 ${taille}px ${couleurs.titre}`;
    return decouper(ctx, texte, max).length;
  }
  function decouper(ctx: CanvasRenderingContext2D, texte: string, max: number): string[] {
    const mots = texte.split(' ');
    const out: string[] = [];
    let cur = '';
    for (const m of mots) {
      const essai = cur ? cur + ' ' + m : m;
      if (ctx.measureText(essai).width > max && cur) (out.push(cur), (cur = m));
      else cur = essai;
    }
    if (cur) out.push(cur);
    return out.slice(0, 3);
  }
  function lignesCentrees(ctx: CanvasRenderingContext2D, texte: string, x: number, y: number, max: number, pas: number, couleur: string) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = couleurs.fond;
    ctx.fillStyle = couleur;
    decouper(ctx, texte, max).forEach((l, i) => {
      ctx.strokeText(l, x, y + i * pas);
      ctx.fillText(l, x, y + i * pas);
    });
  }

  function jonction(ctx: CanvasRenderingContext2D, v: Vis) {
    ctx.beginPath();
    ctx.moveTo(v.x, v.y - 8);
    ctx.lineTo(v.x + 8, v.y);
    ctx.lineTo(v.x, v.y + 8);
    ctx.lineTo(v.x - 8, v.y);
    ctx.closePath();
    ctx.fillStyle = couleurs.surface;
    ctx.fill();
    ctx.strokeStyle = couleurs.encre2;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = couleurs.encre2;
    ctx.fillRect(v.x - 4, v.y - 0.75, 8, 1.5);
    ctx.fillRect(v.x - 0.75, v.y - 4, 1.5, 8);
  }

  function pilule(ctx: CanvasRenderingContext2D, v: Vis, k: number) {
    const n = v.n!;
    const x = v.x - v.w / 2, y = v.y - v.h / 2;
    const sel = selection === v.id;
    const surv = survol === v.id;
    const col = forgeCouleur(n.forge);
    // halo de la sélection
    if (sel) {
      ctx.beginPath();
      ctx.roundRect(x - 6, y - 6, v.w + 12, v.h + 12, v.h / 2 + 6);
      ctx.fillStyle = couleurs.accent;
      ctx.globalAlpha *= 0.18;
      ctx.fill();
      ctx.globalAlpha /= 0.18;
    }
    if (surv || sel) {
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    ctx.beginPath();
    if (n.type === 'fondation') {
      // une fondation : cartouche aux angles coupés
      const c = 8;
      ctx.moveTo(x + c, y); ctx.lineTo(x + v.w - c, y); ctx.lineTo(x + v.w, y + c);
      ctx.lineTo(x + v.w, y + v.h - c); ctx.lineTo(x + v.w - c, y + v.h); ctx.lineTo(x + c, y + v.h);
      ctx.lineTo(x, y + v.h - c); ctx.lineTo(x, y + c); ctx.closePath();
    } else if (n.type === 'carte') {
      ctx.roundRect(x, y, v.w, v.h, 4);
    } else ctx.roundRect(x, y, v.w, v.h, v.h / 2);
    ctx.fillStyle = forgeDoux(n.forge);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = sel ? 3 : n.type === 'fondation' ? 2.4 : 2;
    ctx.strokeStyle = sel ? couleurs.accent : n.type === 'fondation' ? couleurs.or : col;
    ctx.stroke();
    if (n.type === 'fondation') {
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, v.w - 8, v.h - 8, 4);
      ctx.stroke();
    }
    // à forger : anneau pointillé
    if (n.due) {
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = couleurs.accent;
      ctx.beginPath();
      ctx.roundRect(x - 4.5, y - 4.5, v.w + 9, v.h + 9, v.h / 2 + 4.5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // texte
    if (k > 0.42) {
      ctx.font = `500 13.5px ${couleurs.police}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = couleurs.encre;
      ctx.fillText(n.nom, v.x, v.y + 0.5);
    }
    // pièges vus : un petit fanion
    if (n.pieges > 0) {
      const fx = x + v.w - 2, fy = y - 1;
      ctx.beginPath();
      ctx.arc(fx, fy, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = couleurs.fragile;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = couleurs.surface;
      ctx.stroke();
      ctx.font = `700 10.5px ${couleurs.police}`;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(n.pieges), fx, fy + 0.5);
    }
    // porteuse fragile : un petit point d'alerte à gauche
    if (porteuseFragile(P, v.id)) {
      ctx.beginPath();
      ctx.arc(x + 1, y + v.h - 1, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = couleurs.or;
      ctx.fill();
    }
  }

  function medaillon(ctx: CanvasRenderingContext2D, v: Vis) {
    const n = v.n!;
    const r = v.w / 2;
    const sel = selection === v.id;
    const surv = survol === v.id;
    // état des notions : un anneau segmenté
    const compte: Record<string, number> = { neuve: 0, fragile: 0, solide: 0, 'maîtrisée': 0 };
    let dues = 0, pieges = 0, total = 0;
    for (const f of domaine.noeuds) {
      if (f.genre !== 'notion') continue;
      if (!(f.parent === v.id || ancetresDe(f.id).includes(v.id))) continue;
      compte[f.forge] = (compte[f.forge] ?? 0) + 1;
      total++;
      if (f.due) dues++;
      pieges += f.pieges;
    }
    // halo
    ctx.beginPath();
    ctx.arc(v.x, v.y, r + (sel || surv ? 22 : 14), 0, Math.PI * 2);
    ctx.fillStyle = teinte(v.racine, sel ? 0.28 : surv ? 0.2 : 0.11);
    ctx.fill();
    // disque
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = surv || sel ? 16 : 8;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.arc(v.x, v.y, r, 0, Math.PI * 2);
    ctx.fillStyle = couleurs.surface;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = sel ? 4 : 3;
    ctx.strokeStyle = sel ? couleurs.accent : teinte(v.racine, 1, 0);
    ctx.stroke();
    // anneau de maîtrise
    let a = -Math.PI / 2;
    ctx.lineWidth = 6;
    ctx.lineCap = 'butt';
    for (const e of ['solide', 'maîtrisée', 'fragile', 'neuve']) {
      const c = compte[e] ?? 0;
      if (!c) continue;
      const d = (c / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(v.x, v.y, r - 8, a + 0.02, a + d - 0.02);
      ctx.strokeStyle = forgeCouleur(e);
      ctx.stroke();
      a += d;
    }
    ctx.lineCap = 'round';
    // emblème
    ctx.fillStyle = teinte(v.racine, 1, sombre ? 14 : -8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const emb = n.embleme || n.titre.slice(0, 1);
    ctx.font = `400 ${emb.length > 2 ? 26 : 38}px ${couleurs.titre}`;
    ctx.fillText(emb, v.x, v.y - 2);
    ctx.font = `600 13px ${couleurs.police}`;
    ctx.fillStyle = couleurs.encre2;
    ctx.fillText(String(total), v.x, v.y + r * 0.46);
    // badges
    if (dues > 0) badge(ctx, v.x + r * 0.74, v.y - r * 0.74, String(dues), couleurs.accent);
    if (pieges > 0) badge(ctx, v.x - r * 0.74, v.y - r * 0.74, '⚑' + pieges, couleurs.fragile);
  }
  function badge(ctx: CanvasRenderingContext2D, x: number, y: number, t: string, c: string) {
    ctx.font = `700 11.5px ${couleurs.police}`;
    const w = Math.max(20, ctx.measureText(t).width + 12);
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = couleurs.surface;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, x, y + 0.5);
  }

  // ── pointeur ─────────────────────────────────────────────────────────────────
  const versMonde = (px: number, py: number) => ({ x: (px - boiteW / 2 - vue.x) / vue.k, y: (py - boiteH / 2 - vue.y) / vue.k });

  function toucher(px: number, py: number): { vis?: Vis; titre?: string; lien?: Lien } {
    const m = versMonde(px, py);
    // titres de territoires (écran)
    for (const t of titres) if (px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h) return { titre: t.id };
    const ordre = [...coupe.noeuds].reverse();
    for (const v of ordre) {
      if (v.genre === 'jonction') {
        if (Math.abs(v.x - m.x) < 11 && Math.abs(v.y - m.y) < 11) return { vis: v };
      } else if (v.genre === 'notion') {
        if (Math.abs(v.x - m.x) <= v.w / 2 + 3 && Math.abs(v.y - m.y) <= v.h / 2 + 3) return { vis: v };
      } else if (Math.hypot(v.x - m.x, v.y - m.y) <= v.w / 2 + 6) return { vis: v };
    }
    // liens : distance à la courbe échantillonnée
    let meilleur: Lien | undefined;
    let d0 = 9 / vue.k;
    for (const l of coupe.liens) {
      const c = courbeDe(l);
      for (let i = 1; i < 12; i++) {
        const [x, y] = pointCourbe(c, i / 12);
        const d = Math.hypot(x - m.x, y - m.y);
        if (d < d0) (d0 = d, (meilleur = l));
      }
    }
    return meilleur ? { lien: meilleur } : {};
  }

  const pointeurs = new Map<number, { x: number; y: number }>();
  let geste: { type: 'rien' | 'pan' | 'noeud' | 'pince'; vis?: Vis; dx?: number; dy?: number; depart: { x: number; y: number }; bouge: boolean; distance?: number; temps: number } | null = null;
  let dernierClic = { id: '', t: 0 };

  function posPointeur(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function surBas(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    const p = posPointeur(e);
    pointeurs.set(e.pointerId, p);
    cam = null;
    suivre = null;
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      geste = { type: 'pince', depart: p, bouge: true, distance: Math.hypot(a.x - b.x, a.y - b.y), temps: maintenant() };
      return;
    }
    const h = toucher(p.x, p.y);
    if (h.vis && h.vis.genre !== 'jonction') {
      const m = versMonde(p.x, p.y);
      geste = { type: 'noeud', vis: h.vis, dx: h.vis.x - m.x, dy: h.vis.y - m.y, depart: p, bouge: false, temps: maintenant() };
    } else geste = { type: 'pan', depart: p, bouge: false, temps: maintenant() };
  }

  function surBouge(e: PointerEvent) {
    const p = posPointeur(e);
    if (!geste || !pointeurs.has(e.pointerId)) {
      majSurvol(p, e);
      return;
    }
    const avant = pointeurs.get(e.pointerId)!;
    pointeurs.set(e.pointerId, p);
    if (geste.type === 'pince' && pointeurs.size >= 2) {
      const [a, b] = [...pointeurs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const f = d / (geste.distance || d);
      zoomerAutour((a.x + b.x) / 2, (a.y + b.y) / 2, f);
      geste.distance = d;
      return;
    }
    if (Math.hypot(p.x - geste.depart.x, p.y - geste.depart.y) > 4) geste.bouge = true;
    if (geste.type === 'noeud' && geste.vis && geste.bouge) {
      const m = versMonde(p.x, p.y);
      geste.vis.fx = m.x + (geste.dx ?? 0);
      geste.vis.fy = m.y + (geste.dy ?? 0);
      sim?.alphaTarget(0.25);
      if (sim && sim.alpha() < 0.25) sim.alpha(0.25);
      reveiller();
    } else if (geste.type === 'pan' && geste.bouge) {
      vue.x += p.x - avant.x;
      vue.y += p.y - avant.y;
      sale = true;
      reveiller();
    }
  }

  function surHaut(e: PointerEvent) {
    const g = geste;
    pointeurs.delete(e.pointerId);
    if (pointeurs.size > 0) return;
    geste = null;
    sim?.alphaTarget(0);
    if (!g) return;
    if (g.type === 'noeud' && g.vis) {
      g.vis.fx = g.vis.fy = null;
      if (!g.bouge) clic(g.vis);
    } else if (g.type === 'pan' && !g.bouge) {
      const p = posPointeur(e);
      const h = toucher(p.x, p.y);
      if (h.titre) fermerGroupe(h.titre);
      else if (h.lien) montrerLien(h.lien, p);
      else selection = null;
    }
    if (g.type === 'pan' || g.type === 'pince') ajusterNiveau();
  }

  function clic(v: Vis) {
    const t = maintenant();
    const double = dernierClic.id === v.id && t - dernierClic.t < 380;
    dernierClic = { id: v.id, t };
    if (v.genre === 'notion') {
      if (double) surOuvrir?.(v.id);
      else selection = v.id;
    } else if (v.genre === 'region' || v.genre === 'theme') {
      selection = v.id;
      ouvrirGroupe(v.id);
    }
  }

  function ouvrirGroupe(id: string) {
    epingles.add(id);
    refuses.delete(id);
    reconstruire(0.9);
    suivre = { id, jusque: maintenant() + 1300 };
    reveiller();
  }
  function fermerGroupe(id: string) {
    const quoi = [id, ...[...epingles, ...auto].filter((x) => ancetresDe(x).includes(id))];
    for (const x of quoi) (epingles.delete(x), auto.delete(x));
    refuses.add(id);
    if (selection && (selection === id || ancetresDe(selection).includes(id))) selection = id;
    reconstruire(0.8);
    suivre = { id, jusque: maintenant() + 900 };
    reveiller();
  }

  function montrerLien(l: Lien, p: { x: number; y: number }) {
    surInfo?.({ x: p.x, y: p.y, titre: l.genre === 'confusion' ? 'À ne pas confondre' : l.genre === 'agrege' ? `${l.n} raisonnement${l.n > 1 ? 's' : ''}` : 'Raisonnement', texte: phrase(P, l), genre: l.genre });
  }

  function majSurvol(p: { x: number; y: number }, e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const h = toucher(p.x, p.y);
    const id = h.vis && h.vis.genre !== 'jonction' ? h.vis.id : null;
    canvas.style.cursor = h.vis || h.titre ? 'pointer' : h.lien ? 'help' : 'grab';
    if (id !== survol) {
      survol = id;
      calculerLumiere();
      reveiller();
    }
    if (h.vis && h.vis.n) {
      const n = h.vis.n;
      const texte =
        n.genre === 'notion'
          ? n.titre
          : n.essence || n.legende;
      surInfo?.({ x: p.x, y: p.y, titre: n.genre === 'notion' ? (n.forge ? `${n.forge}${n.due ? ' · à forger' : ''}${n.pieges ? ` · ${n.pieges} piège${n.pieges > 1 ? 's' : ''}` : ''}` : '') : n.titre, texte, genre: n.genre });
    } else if (h.lien) {
      survolLien = h.lien;
      surInfo?.({ x: p.x, y: p.y, titre: h.lien.genre === 'confusion' ? 'À ne pas confondre' : h.lien.genre === 'agrege' ? `${h.lien.n} raisonnement${h.lien.n > 1 ? 's' : ''}` : 'Raisonnement', texte: phrase(P, h.lien), genre: h.lien.genre });
    } else {
      survolLien = null;
      surInfo?.(null);
    }
  }

  function zoomerAutour(px: number, py: number, f: number) {
    const k = Math.max(0.16, Math.min(3.4, vue.k * f));
    const r = k / vue.k;
    const cx = px - boiteW / 2, cy = py - boiteH / 2;
    vue.x = cx - (cx - vue.x) * r;
    vue.y = cy - (cy - vue.y) * r;
    vue.k = k;
    sale = true;
    reveiller();
  }
  let minuteurNiveau = 0;
  function surRoue(e: WheelEvent) {
    e.preventDefault();
    cam = null;
    suivre = null;
    const r = canvas.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
    zoomerAutour(e.clientX - r.left, e.clientY - r.top, f);
    clearTimeout(minuteurNiveau);
    minuteurNiveau = window.setTimeout(ajusterNiveau, 90);
  }

  // ── cycle de vie ──────────────────────────────────────────────────────────────
  let observateur: ResizeObserver | null = null;
  let themeObs: MutationObserver | null = null;

  function charger() {
    P = preparer(domaine);
    epingles.clear();
    auto = new Set();
    refuses.clear();
    coupe = { noeuds: [], liens: [], parId: new Map(), repDe: new Map(), territoires: [] };
    cadre = false;
    reconstruire(1);
    // une chaleur de départ plus longue pour que la carte se pose avant le premier cadrage
    for (let i = 0; i < 80; i++) sim?.tick();
    centrer(false);
    cadre = true;
    if (selection && P.noeud.has(selection)) viser(selection);
  }

  onMount(() => {
    lireCouleurs();
    boiteW = boite.clientWidth;
    boiteH = boite.clientHeight;
    charger();
    if (import.meta.env.DEV)
      // sonde de développement (absente de la version construite)
      (window as unknown as Record<string, unknown>).__royaume = {
        ouvrirTout: () => {
          for (const n of domaine.noeuds) if (n.genre !== 'notion') epingles.add(n.id);
          reconstruire(1);
          for (let i = 0; i < 120; i++) sim?.tick();
          centrer(false);
        },
        stats: () => ({ etendue: (() => { const xs = coupe.noeuds.map((v) => v.x), ys = coupe.noeuds.map((v) => v.y); return [Math.round(Math.max(...xs) - Math.min(...xs)), Math.round(Math.max(...ys) - Math.min(...ys))]; })(), noeuds: coupe.noeuds.length, liens: coupe.liens.length, dessinMs: +mesure.dessin.toFixed(2), simMs: +mesure.sim.toFixed(2), images: mesure.images, k: +vue.k.toFixed(2), alpha: +(sim?.alpha() ?? 0).toFixed(3) })
      };
    observateur = new ResizeObserver(() => {
      const premier = !boiteW;
      boiteW = boite.clientWidth;
      boiteH = boite.clientHeight;
      if (premier && boiteW) centrer(false);
      sale = true;
      reveiller();
    });
    observateur.observe(boite);
    themeObs = new MutationObserver(() => lireCouleurs());
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', lireCouleurs);
    document.fonts?.ready.then(() => lireCouleurs());
    const visibilite = () => (document.hidden ? (sim?.stop(), undefined) : (sim?.restart(), reveiller()));
    document.addEventListener('visibilitychange', visibilite);
    canvas.addEventListener('wheel', surRoue, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      sim?.stop();
      observateur?.disconnect();
      themeObs?.disconnect();
      mq.removeEventListener('change', lireCouleurs);
      document.removeEventListener('visibilitychange', visibilite);
      canvas.removeEventListener('wheel', surRoue);
    };
  });

  // Un autre royaume : on recommence la carte.
  let domaineVu = '';
  $effect(() => {
    const d = domaine.cours;
    const donnees = domaine;
    void donnees;
    untrack(() => {
      if (!canvas) return;
      if (d !== domaineVu) {
        domaineVu = d;
        lireCouleurs();
        charger();
      } else {
        // les données ont bougé (Merlin a écrit une note) : même carte, mêmes groupes ouverts
        P = preparer(domaine);
        reconstruire(0.4);
      }
    });
  });
  $effect(() => {
    void selection;
    void filtre;
    untrack(() => {
      if (!P) return;
      calculerLumiere();
      reveiller();
    });
  });
</script>

<div class="carte-royaume" bind:this={boite}>
  <canvas
    bind:this={canvas}
    onpointerdown={surBas}
    onpointermove={surBouge}
    onpointerup={surHaut}
    onpointercancel={surHaut}
    onpointerleave={() => {
      if (!geste) {
        survol = null;
        surInfo?.(null);
        calculerLumiere();
        reveiller();
      }
    }}
    ondblclick={(e) => {
      const r = canvas.getBoundingClientRect();
      const h = toucher(e.clientX - r.left, e.clientY - r.top);
      if (h.vis?.genre === 'notion') surOuvrir?.(h.vis.id);
    }}
    aria-label="Carte du royaume : régions, thèmes et notions"
  ></canvas>
</div>

<style>
  .carte-royaume {
    position: absolute;
    inset: 0;
    overflow: hidden;
    touch-action: none;
  }
  canvas {
    display: block;
    touch-action: none;
    cursor: grab;
  }
</style>
