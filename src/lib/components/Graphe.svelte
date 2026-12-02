<script lang="ts">
  // Graphe de compréhension : une flèche = « mène à ». Une jonction ⊕ = des prémisses qui, ENSEMBLE,
  // impliquent la notion (une ligne « [[a]] + [[b]] » de « Découle de »).
  import { onMount } from 'svelte';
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
  }
  interface A {
    source: string | N;
    cible: string;
    target?: string | N;
    genre: string;
  }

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

  let canvas: HTMLCanvasElement;
  let boite: HTMLDivElement;
  let survol = $state<N | null>(null);
  let pos = $state({ x: 0, y: 0 });
  let vue = { x: 0, y: 0, k: 1 };
  let sim: Simulation<N, undefined> | null = null;
  let ns: N[] = [];
  let as: { source: N; target: N; genre: string }[] = [];
  let lignee = new Set<string>();
  let couleurs: Record<string, string> = {};
  let raf = 0;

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
      fond: v('--surface'),
      accent: v('--accent'),
      danger: v('--f-fragile'),
      police: v('--police') || 'serif'
    };
  }

  // Niveau = longueur du plus long chemin de prérequis (pour une lecture du haut vers le bas).
  function niveaux(nodes: N[], links: { s: string; t: string }[]) {
    const entrants = new Map<string, string[]>();
    for (const l of links) (entrants.get(l.t) ?? entrants.set(l.t, []).get(l.t)!).push(l.s);
    const memo = new Map<string, number>();
    const pile = new Set<string>();
    const niv = (id: string): number => {
      if (memo.has(id)) return memo.get(id)!;
      if (pile.has(id)) return 0; // cycle : on coupe
      pile.add(id);
      const e = entrants.get(id) ?? [];
      const v = e.length ? Math.max(...e.map(niv)) + 1 : 0;
      pile.delete(id);
      memo.set(id, v);
      return v;
    };
    for (const n of nodes) n.niveau = niv(n.id);
  }

  function construire() {
    const anciens = new Map(ns.map((n) => [n.id, n]));
    const visibles = noeuds.filter((n) => n.genre === 'jonction' || filtre(n));
    const ids = new Set(visibles.map((n) => n.id));
    let liens = aretes.map((a) => ({ s: typeof a.source === 'string' ? a.source : a.source.id, t: a.cible, genre: a.genre })).filter((l) => ids.has(l.s) && ids.has(l.t));
    // une jonction sans conclusion ou avec moins de 2 prémisses visibles disparaît
    const jonctionsOk = new Set(
      visibles.filter((n) => n.genre === 'jonction' && liens.filter((l) => l.t === n.id).length >= 1 && liens.some((l) => l.s === n.id)).map((n) => n.id)
    );
    const gardes = visibles.filter((n) => n.genre !== 'jonction' || jonctionsOk.has(n.id));
    const idsG = new Set(gardes.map((n) => n.id));
    liens = liens.filter((l) => idsG.has(l.s) && idsG.has(l.t));
    ns = gardes.map((n) => {
      const a = anciens.get(n.id);
      return { ...n, x: a?.x, y: a?.y, vx: a?.vx, vy: a?.vy };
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
    const maxNiv = Math.max(0, ...ns.map((n) => n.niveau ?? 0));
    sim?.stop();
    sim = forceSimulation<N>(ns)
      .force(
        'lien',
        forceLink<N, { source: N; target: N; genre: string }>(as)
          .id((d) => d.id)
          .distance((l) => (l.target.genre === 'jonction' || l.source.genre === 'jonction' ? 38 : 85))
          .strength(0.7)
      )
      .force('charge', forceManyBody<N>().strength((n) => (n.genre === 'jonction' ? -60 : -420)))
      .force('collision', forceCollide<N>((n) => (n.genre === 'jonction' ? 8 : rayon(n) + 34)).strength(0.9))
      .force('x', forceX<N>(0).strength(hierarchique ? 0.012 : 0.05))
      .force('y', forceY<N>((n) => (hierarchique ? ((n.niveau ?? 0) - maxNiv / 2) * 95 : 0)).strength(hierarchique ? 0.35 : 0.06))
      .alphaDecay(0.03)
      .on('tick', dessinerBientot);
    calculerLignee();
  }

  function rayon(n: N) {
    if (n.genre === 'jonction') return 4;
    return 7 + Math.min(8, Math.sqrt(n.degre ?? 0) * 2.4);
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

  function couperTexte(ctx: CanvasRenderingContext2D, t: string, max: number) {
    if (ctx.measureText(t).width <= max) return t;
    let s = t;
    while (s.length > 4 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s + '…';
  }

  function dessiner() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = boite.clientWidth;
    const h = boite.clientHeight;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2 + vue.x, h / 2 + vue.y);
    ctx.scale(vue.k, vue.k);
    const actifs = lignee.size > 0;
    const estil = (id: string) => !actifs || lignee.has(id);

    // arêtes
    for (const a of as) {
      const s = a.source;
      const t = a.target;
      if (s.x == null || t.x == null) continue;
      const on = estil(s.id) && estil(t.id);
      ctx.globalAlpha = on ? 0.75 : 0.08;
      ctx.strokeStyle = on && actifs ? couleurs.accent : couleurs.bord;
      ctx.lineWidth = (on && actifs ? 1.8 : 1.2) / Math.sqrt(vue.k);
      ctx.setLineDash(t.genre === 'fantome' || s.genre === 'fantome' ? [4, 4] : []);
      const dx = t.x! - s.x!;
      const dy = t.y! - s.y!;
      const d = Math.hypot(dx, dy) || 1;
      const rt = rayon(t) + 3;
      const ex = t.x! - (dx / d) * rt;
      const ey = t.y! - (dy / d) * rt;
      ctx.beginPath();
      ctx.moveTo(s.x!, s.y!);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      if (t.genre !== 'jonction') {
        const ang = Math.atan2(dy, dx);
        const L = 7;
        ctx.setLineDash([]);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - L * Math.cos(ang - 0.4), ey - L * Math.sin(ang - 0.4));
        ctx.lineTo(ex - L * Math.cos(ang + 0.4), ey - L * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.setLineDash([]);

    // nœuds
    for (const n of ns) {
      if (n.x == null) continue;
      ctx.globalAlpha = estil(n.id) ? 1 : 0.15;
      const r = rayon(n);
      if (n.genre === 'jonction') {
        ctx.fillStyle = couleurs.fond;
        ctx.strokeStyle = couleurs.encre3;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(n.x, n.y!, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(n.x - 2.5, n.y!);
        ctx.lineTo(n.x + 2.5, n.y!);
        ctx.moveTo(n.x, n.y! - 2.5);
        ctx.lineTo(n.x, n.y! + 2.5);
        ctx.stroke();
        continue;
      }
      if (n.due) {
        ctx.strokeStyle = couleurs.danger;
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(n.x, n.y!, r + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(n.x, n.y!, r, 0, Math.PI * 2);
      if (n.genre === 'fantome') {
        ctx.fillStyle = couleurs.fond;
        ctx.fill();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = couleurs.fantome;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = couleurs[n.forge] ?? couleurs.neuve;
        ctx.fill();
        ctx.strokeStyle = couleurs.fond;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (n.id === selection) {
        ctx.strokeStyle = couleurs.encre;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(n.x, n.y!, r + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (n.pieges > 0 && n.genre === 'notion') {
        ctx.fillStyle = couleurs.danger;
        ctx.beginPath();
        ctx.arc(n.x + r * 0.75, n.y! - r * 0.75, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // étiquette
      if (vue.k > 0.55 || n.id === selection) {
        ctx.font = `${n.id === selection ? 700 : 500} 13px ${couleurs.police}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const t = couperTexte(ctx, n.titre, 170);
        ctx.lineWidth = 4;
        ctx.strokeStyle = couleurs.fond;
        ctx.strokeText(t, n.x, n.y! + r + 5);
        ctx.fillStyle = n.genre === 'fantome' ? couleurs.encre3 : couleurs.encre;
        ctx.fillText(t, n.x, n.y! + r + 5);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ─── Interactions : pan, zoom, glisser, clic ─────────────────────────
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

  function bas(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    survol = null;
    if (pointeurs.size === 2) {
      // Le deuxième doigt annule le glissement d'un nœud commencé par le premier.
      if (glisse?.n) {
        glisse.n.fx = null;
        glisse.n.fy = null;
        sim?.alphaTarget(0);
      }
      const [a, b] = [...pointeurs.values()];
      const m = milieu(a, b);
      pince = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), k: vue.k, mx: m.x, my: m.y, vx: vue.x, vy: vue.y };
      glisse = null;
      return;
    }
    if (pointeurs.size > 2) return;
    const n = trouver(e.clientX, e.clientY);
    glisse = { n, x0: e.clientX, y0: e.clientY, vx0: vue.x, vy0: vue.y, bouge: false };
    if (n) {
      n.fx = n.x;
      n.fy = n.y;
      sim?.alphaTarget(0.15).restart();
    }
  }
  function bouge(e: PointerEvent) {
    if (pointeurs.has(e.pointerId)) pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pince && pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      const k2 = Math.max(0.2, Math.min(4, (pince.k * Math.hypot(a.x - b.x, a.y - b.y)) / pince.d));
      const m = milieu(a, b);
      // le point du monde sous le milieu initial reste sous le milieu actuel
      vue.x = m.x - ((pince.mx - pince.vx) * k2) / pince.k;
      vue.y = m.y - ((pince.my - pince.vy) * k2) / pince.k;
      vue.k = k2;
      dessinerBientot();
      return;
    }
    if (!glisse) {
      if (e.pointerType !== 'mouse') return;
      const n = trouver(e.clientX, e.clientY);
      survol = n;
      const r = boite.getBoundingClientRect();
      pos = { x: e.clientX - r.left, y: e.clientY - r.top };
      canvas.style.cursor = n ? 'pointer' : 'grab';
      return;
    }
    const dx = e.clientX - glisse.x0;
    const dy = e.clientY - glisse.y0;
    if (Math.hypot(dx, dy) > 3) glisse.bouge = true;
    if (glisse.n) {
      const p = versMonde(e.clientX, e.clientY);
      glisse.n.fx = p.x;
      glisse.n.fy = p.y;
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
    if (g.n) {
      g.n.fx = null;
      g.n.fy = null;
      sim?.alphaTarget(0);
    }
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
    const k2 = Math.max(0.2, Math.min(4, vue.k * Math.exp(-e.deltaY * 0.0015)));
    vue.x = mx - ((mx - vue.x) * k2) / vue.k;
    vue.y = my - ((my - vue.y) * k2) / vue.k;
    vue.k = k2;
    dessinerBientot();
  }
  function double(e: MouseEvent) {
    const n = trouver(e.clientX, e.clientY);
    if (n && n.genre !== 'fantome') surOuvrir?.(n.id);
  }

  export function centrer() {
    if (!ns.length) return;
    const xs = ns.map((n) => n.x ?? 0);
    const ys = ns.map((n) => n.y ?? 0);
    const w = boite.clientWidth;
    const h = boite.clientHeight;
    const bw = Math.max(...xs) - Math.min(...xs) + 160;
    const bh = Math.max(...ys) - Math.min(...ys) + 120;
    vue.k = Math.max(0.25, Math.min(1.6, Math.min(w / bw, h / bh)));
    vue.x = (-(Math.max(...xs) + Math.min(...xs)) / 2) * vue.k;
    vue.y = (-(Math.max(...ys) + Math.min(...ys)) / 2) * vue.k;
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
    // reconstruire quand les données, le filtre ou le mode changent
    void noeuds;
    void aretes;
    void filtre;
    void hierarchique;
    construire();
    let premier = true;
    sim?.on('end', () => {
      if (premier) centrer();
      premier = false;
    });
  });
  $effect(() => {
    void selection;
    calculerLignee();
    dessinerBientot();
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
    setTimeout(centrer, 900);
    document.fonts?.ready.then(dessinerBientot);
    return () => {
      ro.disconnect();
      mo.disconnect();
      mq.removeEventListener('change', theme);
      sim?.stop();
      cancelAnimationFrame(raf);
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
    aria-label="Graphe des notions : glisser pour déplacer, molette ou pincer pour zoomer, toucher pour sélectionner, double-toucher pour ouvrir"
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
  .graphe {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    touch-action: none;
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
