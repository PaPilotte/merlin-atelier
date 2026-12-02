<script lang="ts">
  import { untrack } from 'svelte';
  // Portrait de phase de ẋ = f(x, y), ẏ = g(x, y) : champ de vecteurs, isoclines nulles,
  // points fixes classés par les valeurs propres de la jacobienne, trajectoires au clic (RK4).
  import { onMount } from 'svelte';
  import { essayerCompiler, type Compilee } from '#lib/shared/expr.ts';
  import { fmt, lireCurseurs } from './outils.ts';
  import Curseurs from './Curseurs.svelte';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);

  let srcX = $state(String(params.dx ?? 'y'));
  let srcY = $state(String(params.dy ?? '-x - 0.3*y'));
  const X: [number, number] = Array.isArray(params.x) ? [Number(params.x[0]), Number(params.x[1])] : [-3, 3];
  const Y: [number, number] = Array.isArray(params.y) ? [Number(params.y[0]), Number(params.y[1])] : [-3, 3];
  const curseurs = lireCurseurs(params.parametres);
  let valeurs = $state(Object.fromEntries(Object.entries(curseurs).map(([k, c]) => [k, c.valeur])));
  let departs = $state<[number, number][]>(Array.isArray(params.departs) ? params.departs.map((p: number[]) => [Number(p[0]), Number(p[1])]) : []);
  let isoclines = $state(true);

  const cx = $derived(essayerCompiler(srcX, 'math'));
  const cy = $derived(essayerCompiler(srcY, 'math'));
  const ok = $derived(!('erreur' in cx) && !('erreur' in cy));

  function champ(x: number, y: number): [number, number] {
    try {
      const env = { ...valeurs, x, y };
      return [(cx as Compilee).eval(env), (cy as Compilee).eval(env)];
    } catch {
      return [NaN, NaN];
    }
  }
  function rk4(x: number, y: number, h: number): [number, number] {
    const [a1, b1] = champ(x, y);
    const [a2, b2] = champ(x + (h / 2) * a1, y + (h / 2) * b1);
    const [a3, b3] = champ(x + (h / 2) * a2, y + (h / 2) * b2);
    const [a4, b4] = champ(x + h * a3, y + h * b3);
    return [x + (h / 6) * (a1 + 2 * a2 + 2 * a3 + a4), y + (h / 6) * (b1 + 2 * b2 + 2 * b3 + b4)];
  }
  function trajectoire(x0: number, y0: number, sens: 1 | -1) {
    const pts: [number, number][] = [[x0, y0]];
    let [x, y] = [x0, y0];
    const h = 0.01 * sens * Math.max(X[1] - X[0], Y[1] - Y[0]) / 6;
    for (let k = 0; k < 4000; k++) {
      [x, y] = rk4(x, y, h);
      if (!isFinite(x) || !isFinite(y) || x < X[0] - 2 * (X[1] - X[0]) || x > X[1] + 2 * (X[1] - X[0]) || y < Y[0] - 2 * (Y[1] - Y[0]) || y > Y[1] + 2 * (Y[1] - Y[0])) break;
      pts.push([x, y]);
    }
    return pts;
  }

  // Points fixes : Newton depuis une grille de départs, puis classement.
  function jacobienne(x: number, y: number) {
    const e = 1e-5;
    const [f1, g1] = champ(x + e, y);
    const [f0, g0] = champ(x - e, y);
    const [f2, g2] = champ(x, y + e);
    const [f3, g3] = champ(x, y - e);
    return [[(f1 - f0) / (2 * e), (f2 - f3) / (2 * e)], [(g1 - g0) / (2 * e), (g2 - g3) / (2 * e)]];
  }
  const fixes = $derived.by(() => {
    if (!ok) return [];
    const out: { x: number; y: number; type: string; l: string }[] = [];
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 8; j++) {
        let x = X[0] + ((X[1] - X[0]) * i) / 8;
        let y = Y[0] + ((Y[1] - Y[0]) * j) / 8;
        for (let k = 0; k < 40; k++) {
          const [f, g] = champ(x, y);
          const J = jacobienne(x, y);
          const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
          if (!isFinite(det) || Math.abs(det) < 1e-12) break;
          const dx = (J[1][1] * f - J[0][1] * g) / det;
          const dy = (-J[1][0] * f + J[0][0] * g) / det;
          x -= dx;
          y -= dy;
          if (Math.hypot(dx, dy) < 1e-10) break;
        }
        const [f, g] = champ(x, y);
        if (!isFinite(x) || Math.hypot(f, g) > 1e-6 || x < X[0] || x > X[1] || y < Y[0] || y > Y[1]) continue;
        if (out.some((p) => Math.hypot(p.x - x, p.y - y) < 1e-4 * (X[1] - X[0]))) continue;
        const J = jacobienne(x, y);
        const tr = J[0][0] + J[1][1];
        const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
        const disc = tr * tr - 4 * det;
        let type: string;
        let l: string;
        if (det < 0) type = 'selle';
        else if (disc >= 0) type = tr < 0 ? 'nœud stable' : tr > 0 ? 'nœud instable' : 'dégénéré';
        else type = Math.abs(tr) < 1e-6 ? 'centre' : tr < 0 ? 'spirale stable' : 'spirale instable';
        if (disc >= 0) l = `λ = ${fmt((tr + Math.sqrt(disc)) / 2)} ; ${fmt((tr - Math.sqrt(disc)) / 2)}`;
        else l = `λ = ${fmt(tr / 2)} ± ${fmt(Math.sqrt(-disc) / 2)}i`;
        out.push({ x, y, type, l });
      }
    return out;
  });

  let canvas: HTMLCanvasElement;
  let boite: HTMLDivElement;
  let raf = 0;
  function dessiner() {
    if (!canvas) return;
    const dpr = devicePixelRatio || 1;
    const w = boite.clientWidth;
    const h = Math.min(520, Math.round(w * ((Y[1] - Y[0]) / (X[1] - X[0]))));
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.documentElement);
    const c = (n: string) => css.getPropertyValue(n).trim();
    ctx.fillStyle = c('--surface');
    ctx.fillRect(0, 0, w, h);
    const sx = (x: number) => ((x - X[0]) / (X[1] - X[0])) * w;
    const sy = (y: number) => h - ((y - Y[0]) / (Y[1] - Y[0])) * h;
    // axes
    ctx.strokeStyle = c('--bord-fort');
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (X[0] < 0 && X[1] > 0) (ctx.moveTo(sx(0), 0), ctx.lineTo(sx(0), h));
    if (Y[0] < 0 && Y[1] > 0) (ctx.moveTo(0, sy(0)), ctx.lineTo(w, sy(0)));
    ctx.stroke();
    if (!ok) return;
    // isoclines nulles (changements de signe sur une grille fine)
    if (isoclines) {
      const n = 120;
      for (const [k, couleur] of [[0, c('--f-solide')], [1, c('--f-fragile')]] as const) {
        ctx.fillStyle = couleur;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            const x = X[0] + ((X[1] - X[0]) * i) / n;
            const y = Y[0] + ((Y[1] - Y[0]) * j) / n;
            const dx = (X[1] - X[0]) / n;
            const dy = (Y[1] - Y[0]) / n;
            const a = champ(x, y)[k];
            const b = champ(x + dx, y)[k];
            const d = champ(x, y + dy)[k];
            if (a * b < 0 || a * d < 0) ctx.fillRect(sx(x + dx / 2) - 1, sy(y + dy / 2) - 1, 2, 2);
          }
      }
    }
    // champ de vecteurs
    const nx = 22;
    const ny = Math.round((nx * h) / w);
    const vecs: [number, number, number, number, number][] = [];
    let mmax = 0;
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= ny; j++) {
        const x = X[0] + ((X[1] - X[0]) * i) / nx;
        const y = Y[0] + ((Y[1] - Y[0]) * j) / ny;
        const [f, g] = champ(x, y);
        const m = Math.hypot(f, g);
        if (isFinite(m)) mmax = Math.max(mmax, m);
        vecs.push([x, y, f, g, m]);
      }
    const L = (w / nx) * 0.42;
    ctx.strokeStyle = c('--encre-3');
    for (const [x, y, f, g, m] of vecs) {
      if (!isFinite(m) || m === 0) continue;
      ctx.globalAlpha = 0.25 + 0.6 * Math.sqrt(m / mmax);
      const ux = (f / m) * L;
      const uy = (-g / m) * L;
      const X0 = sx(x) - ux / 2;
      const Y0 = sy(y) - uy / 2;
      ctx.beginPath();
      ctx.moveTo(X0, Y0);
      ctx.lineTo(X0 + ux, Y0 + uy);
      const ang = Math.atan2(uy, ux);
      ctx.lineTo(X0 + ux - 4 * Math.cos(ang - 0.5), Y0 + uy - 4 * Math.sin(ang - 0.5));
      ctx.moveTo(X0 + ux, Y0 + uy);
      ctx.lineTo(X0 + ux - 4 * Math.cos(ang + 0.5), Y0 + uy - 4 * Math.sin(ang + 0.5));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // trajectoires
    ctx.lineWidth = 2;
    ctx.strokeStyle = c('--accent');
    for (const [x0, y0] of departs) {
      for (const sens of [1, -1] as const) {
        const pts = trajectoire(x0, y0, sens);
        ctx.globalAlpha = sens === 1 ? 1 : 0.35;
        ctx.beginPath();
        pts.forEach(([x, y], k) => (k ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = c('--accent');
      ctx.beginPath();
      ctx.arc(sx(x0), sy(y0), 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // points fixes
    for (const p of fixes) {
      const stable = p.type.includes('stable') && !p.type.includes('instable');
      ctx.beginPath();
      ctx.arc(sx(p.x), sy(p.y), 6, 0, Math.PI * 2);
      ctx.fillStyle = stable ? c('--encre') : c('--surface');
      ctx.strokeStyle = c('--encre');
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }
  }
  function cliquer(e: MouseEvent) {
    const r = canvas.getBoundingClientRect();
    const x = X[0] + ((e.clientX - r.left) / r.width) * (X[1] - X[0]);
    const y = Y[1] - ((e.clientY - r.top) / r.height) * (Y[1] - Y[0]);
    departs = [...departs.slice(-11), [x, y]];
  }
  $effect(() => {
    void [srcX, srcY, departs, isoclines, JSON.stringify(valeurs), fixes];
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(dessiner);
  });
  onMount(() => {
    const ro = new ResizeObserver(() => requestAnimationFrame(dessiner));
    ro.observe(boite);
    return () => ro.disconnect();
  });
</script>

<div class="sim">
  <div class="equations">
    <label><span class="mono">ẋ =</span><input class="champ mono" bind:value={srcX} spellcheck="false" /></label>
    <label><span class="mono">ẏ =</span><input class="champ mono" bind:value={srcY} spellcheck="false" /></label>
    {#if 'erreur' in cx}<p class="err">ẋ : {cx.erreur}</p>{/if}
    {#if 'erreur' in cy}<p class="err">ẏ : {cy.erreur}</p>{/if}
  </div>
  <div class="toile" bind:this={boite}>
    <canvas bind:this={canvas} onclick={cliquer} aria-label="Portrait de phase : clique pour lancer une trajectoire"></canvas>
  </div>
  <div class="ligne petit-texte legende">
    <span>Clique pour lancer une trajectoire (pâle : passé).</span>
    <label class="ligne"><input type="checkbox" bind:checked={isoclines} /> isoclines <i class="vert">ẋ = 0</i> <i class="orange">ẏ = 0</i></label>
    <span class="espace"></span>
    <button class="bouton petit discret" onclick={() => (departs = [])}>Effacer</button>
  </div>
  <Curseurs {curseurs} bind:valeurs />
  {#if fixes.length}
    <table class="petit-texte">
      <thead><tr><th>Point fixe</th><th>Type</th><th>Valeurs propres de la jacobienne</th></tr></thead>
      <tbody>{#each fixes as p}<tr><td class="mono">({fmt(p.x)}, {fmt(p.y)})</td><td>{p.type}</td><td class="mono">{p.l}</td></tr>{/each}</tbody>
    </table>
  {/if}
</div>

<style>
  .sim {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .equations {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  .equations label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .equations .champ {
    padding: 0.3em 0.5em;
  }
  .toile {
    width: 100%;
  }
  canvas {
    width: 100%;
    display: block;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    cursor: crosshair;
  }
  .legende {
    flex-wrap: wrap;
    color: var(--encre-2);
  }
  .vert {
    color: var(--f-solide);
    font-style: normal;
  }
  .orange {
    color: var(--f-fragile);
    font-style: normal;
  }
  .err {
    color: var(--danger);
    font-size: 0.85rem;
    margin: 0;
    grid-column: 1 / -1;
  }
  table {
    border-collapse: collapse;
  }
  th,
  td {
    text-align: left;
    padding: 0.25rem 0.8rem 0.25rem 0;
    border-bottom: 1px solid var(--bord);
  }
  @media (max-width: 600px) {
    .equations {
      grid-template-columns: 1fr;
    }
  }
</style>
