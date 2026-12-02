<script lang="ts">
  // Graphe de compréhension, en cercles autour du grimoire.
  // Une flèche = « mène à ». Une jonction ⊕ = des prémisses qui, ENSEMBLE, impliquent la notion
  // (une ligne « [[a]] + [[b]] » de « Découle de »). En mode « par niveaux », les fondations sont
  // près du centre et chaque cercle s'éloigne d'un cran de raisonnement ; chaque cours occupe un secteur.
  //
  // Performance : la disposition est calculée par tranches de quelques millisecondes (jamais de longue
  // tâche qui fige la page), le dessin est groupé (un tracé par couleur), les libellés sont mis en cache
  // et seuls ceux à l'écran sont dessinés.
  import { onMount, untrack } from 'svelte';
  import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY, type Simulation } from 'd3-force';

  interface N {
    id: string;
    genre: 'notion' | 'fantome' | 'jonction';
    titre: string;
    cours: string;
    forge: string;
    due: boolean;
    pieges: number;
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    fx?: number | null;
    fy?: number | null;
    niveau?: number;
    degre?: number;
    angle?: number;
    etiquette?: string;
    largeur?: number; // largeur du libellé à 13 px (mise en cache)
  }
  interface A {
    source: string | N;
    cible: string;
    target?: string | N;
    genre: string;
  }
  type L = { source: N; target: N; genre: string };

  let {
    noeuds,
    aretes,
    selection = $bindable<string | null>(null),
    filtre = (_n: N) => true,
    hierarchique = true,
    surOuvrir
  }: {
    noeuds: N[];
    aretes: A[];
    selection?: string | null;
    filtre?: (n: N) => boolean;
    hierarchique?: boolean;
    surOuvrir?: (id: string) => void;
  } = $props();

  const R0 = 95; // rayon du premier cercle
  const PAS = 85; // écart entre deux cercles (un cran de raisonnement)
  const CENTRE = 30; // l'icône du grimoire

  let canvas: HTMLCanvasElement;
  let boite: HTMLDivElement;
  let survol = $state<N | null>(null);
  let pos = $state({ x: 0, y: 0 });
  let vue = { x: 0, y: 0, k: 1 };
  let sim: Simulation<N, undefined> | null = null;
  let ns: N[] = [];
  let as: L[] = [];
  let maxNiv = 0;
  let rayons: number[] = []; // rayon de chaque cercle de niveau
  let lignee = new Set<string>();
  let couleurs: Record<string, string> = {};
  let raf = 0;
  let calcul = 0;
  let centrerApres = true;
  let cadre = false; // premier cadrage fait (une fois la zone dimensionnée)

  function lireCouleurs() {
    const s = getComputedStyle(document.documentElement);
    const v = (n: string) => s.getPropertyValue(n).trim();
    couleurs = {
      neuve: v('--f-neuve'),
      fragile: v('--f-fragile'),
      solide: v('--f-solide'),
      'maîtrisée': v('--f-maitrisee'),
      fantome: v('--f-fantome'),
      encre: v('--encre'),
      encre3: v('--encre-3'),
      bord: v('--bord-fort'),
      anneau: v('--bord'),
      fond: v('--surface'),
      accent: v('--accent'),
      or: v('--or'),
      danger: v('--f-fragile'),
      police: v('--police') || 'serif'
    };
    for (const n of ns) n.etiquette = n.largeur = undefined; // la police a pu changer : libellés à recouper
  }

  // Niveau = longueur du plus long chemin de prérequis (0 = fondation, près du centre).
  // Une jonction ⊕ est un demi-cran : prémisses → ⊕ → conclusion = un cran.
  function niveaux(nodes: N[], links: { s: string; t: string }[]) {
    const parId = new Map(nodes.map((n) => [n.id, n]));
    const entrants = new Map<string, string[]>();
    for (const l of links) (entrants.get(l.t) ?? entrants.set(l.t, []).get(l.t)!).push(l.s);
    const memo = new Map<string, number>();
    const pile = new Set<string>();
    const pas = (a: string, b: string) => (parId.get(a)?.genre === 'jonction' || parId.get(b)?.genre === 'jonction' ? 0.5 : 1);
    const niv = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      if (pile.has(id)) return 0; // cycle : on coupe
      pile.add(id);
      const e = entrants.get(id) ?? [];
      const v = e.length ? Math.max(...e.map((s) => niv(s) + pas(s, id))) : 0;
      pile.delete(id);
      memo.set(id, v);
      return v;
    };
    for (const n of nodes) n.niveau = niv(n.id);
  }

  const rayon = (n: N) => (n.genre === 'jonction' ? 4 : 7 + Math.min(8, Math.sqrt(n.degre ?? 0) * 2.4));
  const rayonCible = (n: N) => {
    const v = n.niveau ?? 0;
    const l = Math.floor(v);
    return (rayons[l] ?? R0) + (v - l) * ((rayons[l + 1] ?? (rayons[l] ?? R0) + PAS) - (rayons[l] ?? R0));
  };

  function construire() {
    const anciens = new Map(ns.map((n) => [n.id, n]));
    const visibles = noeuds.filter((n) => n.genre === 'jonction' || filtre(n));
    const ids = new Set(visibles.map((n) => n.id));
    let liens = aretes.map((a) => ({ s: typeof a.source === 'string' ? a.source : a.source.id, t: a.cible, genre: a.genre })).filter((l) => ids.has(l.s) && ids.has(l.t));
    // une jonction sans conclusion ou sans prémisse visible disparaît
    const jonctionsOk = new Set(visibles.filter((n) => n.genre === 'jonction' && liens.some((l) => l.t === n.id) && liens.some((l) => l.s === n.id)).map((n) => n.id));
    const gardes = visibles.filter((n) => n.genre !== 'jonction' || jonctionsOk.has(n.id));
    const idsG = new Set(gardes.map((n) => n.id));
    liens = liens.filter((l) => idsG.has(l.s) && idsG.has(l.t));
    ns = gardes.map((n) => {
      const a = anciens.get(n.id);
      return { ...n, x: a?.x, y: a?.y, vx: 0, vy: 0 };
    });
    niveaux(ns, liens);
    const parId = new Map(ns.map((n) => [n.id, n]));
    for (const n of ns) n.degre = 0;
    as = liens.map((l) => {
      const s = parId.get(l.s)!;
      const t = parId.get(l.t)!;
      s.degre!++;
      t.degre!++;
      return { source: s, target: t, genre: l.genre };
    });
    maxNiv = Math.ceil(Math.max(0, ...ns.map((n) => n.niveau ?? 0)));
    // Chaque cercle est assez grand pour porter ses notions côte à côte (≈ 48 unités chacune).
    const parNiveau = new Array(maxNiv + 1).fill(0);
    for (const n of ns) if (n.genre !== 'jonction') parNiveau[Math.round(n.niveau ?? 0)]++;
    rayons = [];
    for (let l = 0; l <= maxNiv; l++) rayons[l] = Math.max(l ? rayons[l - 1] + PAS : R0, (parNiveau[l] * 48) / (2 * Math.PI));

    sim?.stop();
    sim = null;
    cancelAnimationFrame(calcul);
    if (hierarchique) placerEnRayons();
    else simuler(anciens.size > 0);
    calculerLignee();
    if (hierarchique) {
      if (centrerApres) cadre = false;
      centrerApres = false;
      dessinerBientot();
    }
  }

  // Disposition radiale : chaque fondation reçoit un secteur proportionnel à ce qui en découle ;
  // ses conséquences rayonnent vers l'extérieur dans ce secteur. Calcul direct, sans animation.
  function placerEnRayons() {
    const parents = new Map<N, N[]>();
    const enfants = new Map<N, N[]>();
    for (const a of as) (parents.get(a.target) ?? parents.set(a.target, []).get(a.target)!).push(a.source);
    const racines: N[] = [];
    for (const n of ns) {
      // parent « porteur » : celui du cran juste en dessous (le plus profond)
      const p = (parents.get(n) ?? []).filter((x) => (x.niveau ?? 0) < (n.niveau ?? 0)).sort((a, b) => (b.niveau ?? 0) - (a.niveau ?? 0))[0];
      if (p) (enfants.get(p) ?? enfants.set(p, []).get(p)!).push(n);
      else racines.push(n);
    }
    const tri = (a: N, b: N) => (a.cours || '~').localeCompare(b.cours || '~') || a.id.localeCompare(b.id);
    const poids = new Map<N, number>();
    const peser = (n: N, vus = new Set<N>()): number => {
      if (poids.has(n)) return poids.get(n)!;
      if (vus.has(n)) return 1;
      vus.add(n);
      const w = 1 + (enfants.get(n) ?? []).reduce((t, c) => t + peser(c, vus), 0);
      poids.set(n, w);
      return w;
    };
    const total = racines.reduce((t, r) => t + peser(r), 0) || 1;
    const placer = (n: N, a0: number, a1: number) => {
      n.angle = (a0 + a1) / 2;
      const r = rayonCible(n);
      n.x = r * Math.cos(n.angle);
      n.y = r * Math.sin(n.angle);
      const cs = (enfants.get(n) ?? []).sort(tri);
      const somme = cs.reduce((t, c) => t + (poids.get(c) ?? 1), 0) || 1;
      let a = a0;
      for (const c of cs) {
        const part = ((a1 - a0) * (poids.get(c) ?? 1)) / somme;
        placer(c, a, a + part);
        a += part;
      }
    };
    let a = -Math.PI / 2;
    for (const r of racines.sort(tri)) {
      const part = (2 * Math.PI * (poids.get(r) ?? 1)) / total;
      placer(r, a, a + part);
      a += part;
    }
  }

  // Mode libre : une simulation de forces, calculée par tranches.
  function simuler(dejaPlaces: boolean) {
    for (const n of ns) {
      if (n.x == null) {
        const a = Math.random() * Math.PI * 2;
        n.x = (R0 + 60) * Math.cos(a);
        n.y = (R0 + 60) * Math.sin(a);
      }
    }
    const horsCentre = (alpha: number) => {
      // personne ne s'assoit sur le grimoire
      for (const n of ns) {
        const d = Math.hypot(n.x!, n.y!) || 1;
        if (d < R0 * 0.75) {
          const k = (((R0 * 0.75 - d) / d) * alpha) / 2;
          n.vx! += n.x! * k;
          n.vy! += n.y! * k;
        }
      }
    };
    sim = forceSimulation<N>(ns)
      .stop()
      .alphaDecay(0.045)
      .force(
        'lien',
        forceLink<N, L>(as)
          .id((d) => d.id)
          .distance((l) => (l.target.genre === 'jonction' || l.source.genre === 'jonction' ? 36 : 80))
          .strength(0.6)
      )
      .force('charge', forceManyBody<N>().strength((n) => (n.genre === 'jonction' ? -40 : -260)).theta(1.1).distanceMax(420))
      .force('collision', forceCollide<N>((n) => (n.genre === 'jonction' ? 7 : rayon(n) + 26)).strength(0.8))
      .force('centre', horsCentre)
      .force('x', forceX<N>(0).strength(0.03))
      .force('y', forceY<N>(0).strength(0.03));
    sim.alpha(dejaPlaces ? 0.5 : 1);
    calculer();
  }

  // Calcul de la disposition par tranches de ~8 ms, puis dessin : la page reste fluide.
  function calculer() {
    cancelAnimationFrame(calcul);
    const tranche = () => {
      if (!sim) return;
      const t0 = performance.now();
      while (sim.alpha() > sim.alphaMin() && performance.now() - t0 < 8) sim.tick();
      if (centrerApres) cadre = false;
      dessiner();
      if (sim.alpha() > sim.alphaMin()) calcul = requestAnimationFrame(tranche);
      else centrerApres = false;
    };
    calcul = requestAnimationFrame(tranche);
  }

  function calculerLignee() {
    lignee = new Set();
    if (!selection) return;
    const haut = new Map<string, string[]>();
    const bas = new Map<string, string[]>();
    for (const a of as) {
      (haut.get(a.target.id) ?? haut.set(a.target.id, []).get(a.target.id)!).push(a.source.id);
      (bas.get(a.source.id) ?? bas.set(a.source.id, []).get(a.source.id)!).push(a.target.id);
    }
    for (const m of [haut, bas]) {
      const pile = [selection];
      while (pile.length) {
        const x = pile.pop()!;
        lignee.add(x);
        for (const y of m.get(x) ?? []) if (!lignee.has(y)) pile.push(y);
      }
    }
  }

  function dessinerBientot() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(dessiner);
  }

  function etiquette(ctx: CanvasRenderingContext2D, n: N) {
    if (n.etiquette != null) return n.etiquette;
    const police = ctx.font;
    ctx.font = `500 13px ${couleurs.police}`; // coupé une fois pour toutes, à la taille de référence
    let s = n.titre;
    if (ctx.measureText(s).width > 170) {
      while (s.length > 4 && ctx.measureText(s + '…').width > 170) s = s.slice(0, -1);
      s += '…';
    }
    n.largeur = ctx.measureText(s).width;
    ctx.font = police;
    return (n.etiquette = s);
  }

  function dessinerGrimoire(ctx: CanvasRenderingContext2D) {
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = couleurs.accent;
    ctx.beginPath();
    ctx.arc(0, 0, CENTRE * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = couleurs.fond;
    ctx.strokeStyle = couleurs.or;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, CENTRE, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // un livre ouvert
    ctx.fillStyle = couleurs.accent;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.quadraticCurveTo(-8, -11, -16, -8);
    ctx.lineTo(-16, 9);
    ctx.quadraticCurveTo(-8, 6, 0, 10);
    ctx.quadraticCurveTo(8, 6, 16, 9);
    ctx.lineTo(16, -8);
    ctx.quadraticCurveTo(8, -11, 0, -6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = couleurs.fond;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(0, 9);
    for (const s of [-1, 1]) {
      ctx.moveTo(s * 4, -3.5);
      ctx.lineTo(s * 12, -5);
      ctx.moveTo(s * 4, 0.5);
      ctx.lineTo(s * 12, -1);
      ctx.moveTo(s * 4, 4.5);
      ctx.lineTo(s * 12, 3);
    }
    ctx.stroke();
  }

  function dessiner() {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = boite.clientWidth;
    const h = boite.clientHeight;
    if (!w || !h) return;
    if (!cadre && ns.length) {
      cadrer();
      cadre = true;
    }
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + vue.x, h / 2 + vue.y);
    ctx.scale(vue.k, vue.k);
    const k = vue.k;
    // zone visible, en coordonnées du monde (pour ne dessiner que ce qui est à l'écran)
    const g0 = (-w / 2 - vue.x) / k - 40;
    const d0 = (w / 2 - vue.x) / k + 40;
    const h0 = (-h / 2 - vue.y) / k - 40;
    const b0 = (h / 2 - vue.y) / k + 40;
    const visible = (n: N) => n.x! > g0 && n.x! < d0 && n.y! > h0 && n.y! < b0;
    const actifs = lignee.size > 0;
    const allume = (id: string) => !actifs || lignee.has(id);

    // Les cercles de niveau et les rayons qui partent du grimoire
    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = couleurs.anneau;
    if (hierarchique) {
      ctx.globalAlpha = 0.7;
      ctx.setLineDash([3 / k, 7 / k]);
      ctx.beginPath();
      for (let l = 0; l <= maxNiv; l++) {
        const r = rayons[l];
        ctx.moveTo(r, 0);
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = actifs ? 0.15 : 0.45;
    ctx.beginPath();
    for (const n of ns) {
      if (n.niveau !== 0 || n.genre === 'jonction') continue;
      const d = Math.hypot(n.x!, n.y!) || 1;
      ctx.moveTo((n.x! / d) * CENTRE, (n.y! / d) * CENTRE);
      ctx.lineTo(n.x! - (n.x! / d) * rayon(n), n.y! - (n.y! / d) * rayon(n));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    dessinerGrimoire(ctx);

    // Arêtes, groupées : éteintes, normales, fantômes (pointillés), lignée allumée
    const groupes = { eteint: new Path2D(), normal: new Path2D(), fantome: new Path2D(), actif: new Path2D() };
    const fleches = { eteint: new Path2D(), normal: new Path2D(), fantome: new Path2D(), actif: new Path2D() };
    for (const a of as) {
      const s = a.source;
      const t = a.target;
      if (s.x == null || t.x == null) continue;
      if (!visible(s) && !visible(t)) continue;
      const on = allume(s.id) && allume(t.id);
      const g = !on ? 'eteint' : actifs ? 'actif' : t.genre === 'fantome' || s.genre === 'fantome' ? 'fantome' : 'normal';
      const dx = t.x - s.x!;
      const dy = t.y! - s.y!;
      const d = Math.hypot(dx, dy) || 1;
      const rt = rayon(t) + 3;
      const ex = t.x - (dx / d) * rt;
      const ey = t.y! - (dy / d) * rt;
      groupes[g].moveTo(s.x!, s.y!);
      groupes[g].lineTo(ex, ey);
      if (t.genre !== 'jonction') {
        const ang = Math.atan2(dy, dx);
        fleches[g].moveTo(ex, ey);
        fleches[g].lineTo(ex - 7 * Math.cos(ang - 0.4), ey - 7 * Math.sin(ang - 0.4));
        fleches[g].lineTo(ex - 7 * Math.cos(ang + 0.4), ey - 7 * Math.sin(ang + 0.4));
        fleches[g].closePath();
      }
    }
    const styles: [keyof typeof groupes, string, number, number, number[]][] = [
      ['eteint', couleurs.bord, 0.08, 1.2, []],
      ['normal', couleurs.bord, 0.8, 1.2, []],
      ['fantome', couleurs.bord, 0.8, 1.2, [4, 4]],
      ['actif', couleurs.accent, 0.9, 1.9, []]
    ];
    for (const [g, c, alpha, lw, tirets] of styles) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ctx.fillStyle = c;
      ctx.lineWidth = lw / Math.sqrt(k);
      ctx.setLineDash(tirets);
      ctx.stroke(groupes[g]);
      ctx.setLineDash([]);
      ctx.fill(fleches[g]);
    }

    // Nœuds, groupés par couleur et par éclairage
    for (const passe of actifs ? [false, true] : [true]) {
      ctx.globalAlpha = passe ? 1 : 0.15;
      const parCouleur = new Map<string, Path2D>();
      const contours = new Path2D();
      const fantomes = new Path2D();
      const jonctions = new Path2D();
      const croix = new Path2D();
      const dues = new Path2D();
      const pieges = new Path2D();
      for (const n of ns) {
        if (n.x == null || allume(n.id) !== passe || !visible(n)) continue;
        const r = rayon(n);
        if (n.genre === 'jonction') {
          jonctions.moveTo(n.x + 5, n.y!);
          jonctions.arc(n.x, n.y!, 5, 0, Math.PI * 2);
          croix.moveTo(n.x - 2.5, n.y!);
          croix.lineTo(n.x + 2.5, n.y!);
          croix.moveTo(n.x, n.y! - 2.5);
          croix.lineTo(n.x, n.y! + 2.5);
          continue;
        }
        if (n.genre === 'fantome') {
          fantomes.moveTo(n.x + r, n.y!);
          fantomes.arc(n.x, n.y!, r, 0, Math.PI * 2);
          continue;
        }
        const c = couleurs[n.forge] ?? couleurs.neuve;
        const p = parCouleur.get(c) ?? parCouleur.set(c, new Path2D()).get(c)!;
        p.moveTo(n.x + r, n.y!);
        p.arc(n.x, n.y!, r, 0, Math.PI * 2);
        contours.moveTo(n.x + r, n.y!);
        contours.arc(n.x, n.y!, r, 0, Math.PI * 2);
        if (n.due) {
          dues.moveTo(n.x + r + 5, n.y!);
          dues.arc(n.x, n.y!, r + 5, 0, Math.PI * 2);
        }
        if (n.pieges > 0) {
          pieges.moveTo(n.x + r * 0.75 + 3.2, n.y! - r * 0.75);
          pieges.arc(n.x + r * 0.75, n.y! - r * 0.75, 3.2, 0, Math.PI * 2);
        }
      }
      ctx.strokeStyle = couleurs.danger;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.stroke(dues);
      ctx.setLineDash([]);
      for (const [c, p] of parCouleur) {
        ctx.fillStyle = c;
        ctx.fill(p);
      }
      ctx.strokeStyle = couleurs.fond;
      ctx.lineWidth = 2;
      ctx.stroke(contours);
      ctx.fillStyle = couleurs.fond;
      ctx.fill(fantomes);
      ctx.fill(jonctions);
      ctx.strokeStyle = couleurs.fantome;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke(fantomes);
      ctx.setLineDash([]);
      ctx.strokeStyle = couleurs.encre3;
      ctx.lineWidth = 1.2;
      ctx.stroke(jonctions);
      ctx.stroke(croix);
      ctx.fillStyle = couleurs.danger;
      ctx.fill(pieges);
    }
    ctx.globalAlpha = 1;
    const sel = selection ? ns.find((n) => n.id === selection) : null;
    if (sel?.x != null) {
      ctx.strokeStyle = couleurs.encre;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sel.x, sel.y!, rayon(sel) + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Libellés : 11 à 13 px à l'écran quel que soit le zoom ; tous pour un petit grimoire,
    // seulement de près pour un grand ; jamais ceux hors de l'écran.
    const seuil = ns.length <= 60 ? 0.3 : ns.length > 120 ? 0.8 : 0.55;
    const taille = Math.min(13, Math.max(11, 13 * k)) / k;
    ctx.font = `500 ${taille}px ${couleurs.police}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = (4 * taille) / 13;
    ctx.strokeStyle = couleurs.fond;
    // Comme sur une carte : un libellé qui chevaucherait un plus important n'est pas dessiné
    // (sélection, lignée, puis les notions les plus reliées passent d'abord).
    const prio = (n: N) => (n.id === selection ? 1e6 : actifs && lignee.has(n.id) ? 1e5 : 0) + (n.degre ?? 0) * 10 + (n.genre === 'fantome' ? 0 : 5);
    const candidats = ns
      .filter((n) => n.genre !== 'jonction' && n.x != null && visible(n) && (k > seuil || n.id === selection || (actifs && lignee.has(n.id))))
      .sort((a, b) => prio(b) - prio(a));
    const poses: [number, number, number, number][] = [];
    const ech = taille / 13;
    for (const n of candidats) {
      const t = etiquette(ctx, n);
      const lw = (n.largeur ?? 0) * ech;
      const y = n.y! + rayon(n) + 5;
      const r: [number, number, number, number] = [n.x! - lw / 2 - 2 * ech, y - ech, n.x! + lw / 2 + 2 * ech, y + 15 * ech];
      if (poses.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
      poses.push(r);
      ctx.globalAlpha = allume(n.id) ? 1 : 0.2;
      ctx.strokeText(t, n.x!, y);
      ctx.fillStyle = n.genre === 'fantome' ? couleurs.encre3 : couleurs.encre;
      ctx.fillText(t, n.x!, y);
    }
    ctx.globalAlpha = 1;
  }

  // ─── Interactions : déplacer, zoomer, pincer, toucher ─────────────────
  function versMonde(cx: number, cy: number) {
    const r = canvas.getBoundingClientRect();
    return { x: (cx - r.left - r.width / 2 - vue.x) / vue.k, y: (cy - r.top - r.height / 2 - vue.y) / vue.k };
  }
  function trouver(cx: number, cy: number): N | null {
    const p = versMonde(cx, cy);
    let meilleur: N | null = null;
    let dmin = Infinity;
    for (const n of ns) {
      if (n.genre === 'jonction' || n.x == null) continue;
      const d = Math.hypot(n.x - p.x, n.y! - p.y);
      if (d < rayon(n) + 8 / vue.k && d < dmin) {
        dmin = d;
        meilleur = n;
      }
    }
    return meilleur;
  }

  let glisse = $state.raw<{ n: N | null; x0: number; y0: number; vx0: number; vy0: number; bouge: boolean } | null>(null);
  const pointeurs = new Map<number, { x: number; y: number }>();
  // Pincer : zoom autour du point entre les deux doigts, et déplacement à deux doigts.
  let pince: { d: number; k: number; mx: number; my: number; vx: number; vy: number } | null = null;
  let dernierTap = { id: '', t: 0 };

  function milieu(a: { x: number; y: number }, b: { x: number; y: number }) {
    const r = canvas.getBoundingClientRect();
    return { x: (a.x + b.x) / 2 - r.left - r.width / 2, y: (a.y + b.y) / 2 - r.top - r.height / 2 };
  }
  function relacher(n: N | null | undefined) {
    if (!n) return;
    n.fx = null;
    n.fy = null;
  }

  function bas(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    survol = null;
    if (pointeurs.size === 2) {
      relacher(glisse?.n); // le deuxième doigt annule le glissement d'un nœud
      const [a, b] = [...pointeurs.values()];
      const m = milieu(a, b);
      pince = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: vue.k, mx: m.x, my: m.y, vx: vue.x, vy: vue.y };
      glisse = null;
      return;
    }
    if (pointeurs.size > 2) return;
    const n = trouver(e.clientX, e.clientY);
    glisse = { n, x0: e.clientX, y0: e.clientY, vx0: vue.x, vy0: vue.y, bouge: false };
  }
  function bouge(e: PointerEvent) {
    if (pointeurs.has(e.pointerId)) pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pince && pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      const k2 = Math.max(0.15, Math.min(4, (pince.k * Math.hypot(a.x - b.x, a.y - b.y)) / pince.d));
      const m = milieu(a, b);
      vue.x = m.x - ((pince.mx - pince.vx) * k2) / pince.k;
      vue.y = m.y - ((pince.my - pince.vy) * k2) / pince.k;
      vue.k = k2;
      dessinerBientot();
      return;
    }
    if (!glisse) {
      if (e.pointerType !== 'mouse') return;
      const n = trouver(e.clientX, e.clientY);
      if (n !== survol) {
        survol = n;
        canvas.style.cursor = n ? 'pointer' : 'grab';
      }
      if (n) {
        const r = boite.getBoundingClientRect();
        pos = { x: e.clientX - r.left, y: e.clientY - r.top };
      }
      return;
    }
    const dx = e.clientX - glisse.x0;
    const dy = e.clientY - glisse.y0;
    if (!glisse.bouge && Math.hypot(dx, dy) > 4) {
      glisse.bouge = true;
      if (glisse.n && sim) {
        // on ne réveille la disposition que si l'on déplace vraiment un nœud
        sim.alpha(Math.max(sim.alpha(), 0.12));
        calculer();
      }
    }
    if (!glisse.bouge) return;
    if (glisse.n) {
      const p = versMonde(e.clientX, e.clientY);
      if (sim) {
        glisse.n.fx = p.x;
        glisse.n.fy = p.y;
        sim.alpha(Math.max(sim.alpha(), 0.08));
        calculer();
      } else {
        // disposition en cercles : le nœud se déplace seul, sans tout recalculer
        glisse.n.x = p.x;
        glisse.n.y = p.y;
        dessinerBientot();
      }
    } else {
      vue.x = glisse.vx0 + dx;
      vue.y = glisse.vy0 + dy;
      dessinerBientot();
    }
  }
  function haut(e: PointerEvent) {
    pointeurs.delete(e.pointerId);
    if (pointeurs.size < 2) pince = null;
    if (!glisse) return;
    const g = glisse;
    glisse = null;
    relacher(g.n);
    if (!g.bouge) {
      // Double toucher sur un nœud : ouvrir sa page (le double-clic de la souris passe par ondblclick).
      const maintenant = performance.now();
      if (e.pointerType !== 'mouse' && g.n && g.n.genre === 'notion' && dernierTap.id === g.n.id && maintenant - dernierTap.t < 350) {
        selection = g.n.id;
        dernierTap = { id: '', t: 0 };
        surOuvrir?.(g.n.id);
        return;
      }
      dernierTap = { id: g.n?.id ?? '', t: maintenant };
      selection = g.n && g.n.genre !== 'jonction' ? (selection === g.n.id ? null : g.n.id) : null;
    }
  }
  function roue(e: WheelEvent) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left - r.width / 2;
    const my = e.clientY - r.top - r.height / 2;
    const k2 = Math.max(0.15, Math.min(4, vue.k * Math.exp(-e.deltaY * 0.0015)));
    vue.x = mx - ((mx - vue.x) * k2) / vue.k;
    vue.y = my - ((my - vue.y) * k2) / vue.k;
    vue.k = k2;
    dessinerBientot();
  }
  function double(e: MouseEvent) {
    const n = trouver(e.clientX, e.clientY);
    if (n && n.genre !== 'fantome') surOuvrir?.(n.id);
  }

  // Tout le graphe à l'écran, grimoire compris, en profitant de toute la surface.
  function cadrer() {
    if (!ns.length || !boite) return;
    const xs = [0, ...ns.map((n) => n.x ?? 0)];
    const ys = [0, ...ns.map((n) => n.y ?? 0)];
    const [g, d, h, b] = [Math.min(...xs) - 110, Math.max(...xs) + 110, Math.min(...ys) - 50, Math.max(...ys) + 70];
    vue.k = Math.max(0.15, Math.min(1.5, boite.clientWidth / (d - g), boite.clientHeight / (b - h)));
    vue.x = (-(g + d) / 2) * vue.k;
    vue.y = (-(h + b) / 2) * vue.k;
  }
  export function centrer() {
    cadrer();
    dessinerBientot();
  }

  export function viser(id: string) {
    const n = ns.find((x) => x.id === id);
    if (!n || n.x == null) return;
    vue.k = Math.max(vue.k, 1);
    vue.x = -n.x * vue.k;
    vue.y = -n.y! * vue.k;
    dessinerBientot();
  }

  $effect(() => {
    // reconstruire quand les données, le filtre ou le mode changent (pas quand la sélection change)
    void noeuds;
    void aretes;
    void filtre;
    void hierarchique;
    untrack(construire);
  });
  $effect(() => {
    void selection;
    untrack(() => {
      calculerLignee();
      dessinerBientot();
    });
  });

  onMount(() => {
    lireCouleurs();
    const ro = new ResizeObserver(dessinerBientot);
    ro.observe(boite);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const theme = () => {
      lireCouleurs();
      dessinerBientot();
    };
    mq.addEventListener('change', theme);
    const mo = new MutationObserver(theme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts?.ready.then(theme);
    return () => {
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', theme);
      sim?.stop();
      cancelAnimationFrame(raf);
      cancelAnimationFrame(calcul);
    };
  });
</script>

<div class="graphe" bind:this={boite}>
  <canvas
    bind:this={canvas}
    onpointerdown={bas}
    onpointermove={bouge}
    onpointerup={haut}
    onpointercancel={haut}
    onpointerleave={() => (survol = null)}
    onwheel={roue}
    ondblclick={double}
    aria-label="Graphe des notions autour du grimoire : glisser pour déplacer, molette ou pincer pour zoomer, toucher pour sélectionner, double-toucher pour ouvrir"
  ></canvas>
  {#if survol && !glisse}
    <div class="info carte" style="left:{pos.x + 14}px; top:{pos.y + 14}px">
      <strong>{survol.titre}</strong>
      <span class="muet petit-texte">
        {#if survol.genre === 'fantome'}Pas encore de note{:else}{survol.cours} · {survol.forge}{survol.due ? ' · à forger' : ''}{survol.pieges ? ` · ${survol.pieges} piège${survol.pieges > 1 ? 's' : ''}` : ''}{/if}
      </span>
    </div>
  {/if}
</div>

<style>
  /* Une feuille de parchemin, plus claire au centre, autour du grimoire ; le grain reste discret
     pour ne rien ôter à la lisibilité des libellés. */
  .graphe {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    touch-action: none;
    background:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.6' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .38 0 0 0 0 .2 0 0 0 .22 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"),
      radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--or) 9%, var(--surface)) 0, var(--surface) 42%, color-mix(in srgb, var(--fond-2) 75%, var(--surface)) 100%);
    box-shadow: inset 0 0 80px color-mix(in srgb, var(--or) 10%, transparent);
  }
  canvas {
    display: block;
    cursor: grab;
  }
  .info {
    position: absolute;
    background: var(--surface);
    pointer-events: none;
    padding: 0.45rem 0.65rem;
    max-width: 300px;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    font-size: 0.9rem;
    z-index: 2;
  }
</style>
