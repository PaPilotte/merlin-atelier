<script lang="ts">
  import { untrack } from 'svelte';
  // Une matrice 2×2 agit sur le plan. Pat peut glisser î et ĵ, éditer les coefficients,
  // animer de I vers A, et (si Merlin l'a demandé) PRÉDIRE avant de révéler det et valeurs propres.
  import { bloquerDefilement } from '#lib/client/gestes.ts';
  import { onMount } from 'svelte';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);

  const init = (Array.isArray(params.matrice) ? params.matrice : [[1, 1], [0, 1]]).map((l: unknown[]) => l.map(Number));
  let a = $state(init[0][0] ?? 1);
  let b = $state(init[0][1] ?? 0);
  let c = $state(init[1][0] ?? 0);
  let d = $state(init[1][1] ?? 1);
  let t = $state(params.animation === false ? 1 : 0);
  const vecteurs: number[][] = Array.isArray(params.vecteurs) ? params.vecteurs : [];
  const editable = params.editable !== false;
  const montrerPropres = params.vecteurs_propres !== false;
  let masques = $state(new Set<string>(Array.isArray(params.masquer) ? params.masquer : []));

  const R = 5; // demi-largeur de la vue
  const S = 40; // pixels par unité
  const W = R * 2 * S;

  // matrice interpolée
  const M = $derived([
    [1 + (a - 1) * t, b * t],
    [c * t, 1 + (d - 1) * t]
  ]);
  const det = $derived(a * d - b * c);
  const tr = $derived(a + d);
  const disc = $derived(tr * tr - 4 * det);
  const valeurs = $derived(
    disc >= 0
      ? [(tr + Math.sqrt(disc)) / 2, (tr - Math.sqrt(disc)) / 2]
      : null
  );
  const propres = $derived.by(() => {
    if (!valeurs) return [];
    const out: { l: number; v: [number, number] }[] = [];
    for (const l of valeurs) {
      // (A − λI)v = 0
      let v: [number, number];
      if (Math.abs(b) > 1e-9) v = [b, l - a];
      else if (Math.abs(c) > 1e-9) v = [l - d, c];
      else v = Math.abs(a - l) < 1e-9 ? [1, 0] : [0, 1];
      const n = Math.hypot(v[0], v[1]) || 1;
      out.push({ l, v: [v[0] / n, v[1] / n] });
      if (valeurs[0] === valeurs[1] && Math.abs(b) < 1e-9 && Math.abs(c) < 1e-9) {
        out.push({ l, v: [0, 1] });
        break;
      }
      if (Math.abs(valeurs[0] - valeurs[1]) < 1e-9) break;
    }
    return out;
  });

  const app = (m: number[][], x: number, y: number): [number, number] => [m[0][0] * x + m[0][1] * y, m[1][0] * x + m[1][1] * y];
  const px = (x: number) => x * S;
  const py = (y: number) => -y * S;
  const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(2)).replace('-', '−');

  const lignes = $derived.by(() => {
    const out: string[] = [];
    for (let k = -R * 2; k <= R * 2; k++) {
      const [x1, y1] = app(M, k, -R * 3);
      const [x2, y2] = app(M, k, R * 3);
      out.push(`M${px(x1)},${py(y1)}L${px(x2)},${py(y2)}`);
      const [x3, y3] = app(M, -R * 3, k);
      const [x4, y4] = app(M, R * 3, k);
      out.push(`M${px(x3)},${py(y3)}L${px(x4)},${py(y4)}`);
    }
    return out.join('');
  });
  const carre = $derived([app(M, 0, 0), app(M, 1, 0), app(M, 1, 1), app(M, 0, 1)].map(([x, y]) => `${px(x)},${py(y)}`).join(' '));
  const detT = $derived(M[0][0] * M[1][1] - M[0][1] * M[1][0]);

  // animation I → A
  let raf = 0;
  function jouer() {
    cancelAnimationFrame(raf);
    const debut = performance.now();
    const pas = (n: number) => {
      const p = Math.min(1, (n - debut) / 1400);
      t = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (p < 1) raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
  }
  onMount(() => {
    if (params.animation !== false) setTimeout(jouer, 300);
    return () => cancelAnimationFrame(raf);
  });

  // glisser î ou ĵ
  let svg: SVGSVGElement;
  let prise: 'i' | 'j' | null = null;
  function versPlan(e: PointerEvent): [number, number] {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W - W / 2;
    const y = ((e.clientY - r.top) / r.height) * W - W / 2;
    const arr = (v: number) => Math.round(v * 4) / 4; // aimanté au quart
    return [arr(x / S), arr(-y / S)];
  }
  function bouger(e: PointerEvent) {
    if (!prise) return;
    const [x, y] = versPlan(e);
    t = 1;
    if (prise === 'i') {
      a = x;
      c = y;
    } else {
      b = x;
      d = y;
    }
  }
  const fleche = (x: number, y: number) => {
    const ang = Math.atan2(-y, x);
    const L = 10;
    const X = px(x);
    const Y = py(y);
    return `M0,0L${X},${Y}M${X},${Y}L${X - L * Math.cos(ang - 0.45)},${Y - L * Math.sin(ang - 0.45)}M${X},${Y}L${X - L * Math.cos(ang + 0.45)},${Y - L * Math.sin(ang + 0.45)}`;
  };
  const reveler = (k: string) => {
    const n = new Set(masques);
    n.delete(k);
    masques = n;
  };
</script>

<div class="sim">
  <svg
    bind:this={svg}
    viewBox="{-W / 2} {-W / 2} {W} {W}"
    class="plan"
    role="img"
    aria-label="Transformation du plan"
    onpointermove={bouger}
    onpointerup={() => (prise = null)}
    onpointerleave={() => (prise = null)}
  >
    <defs>
      <clipPath id="cadre"><rect x={-W / 2} y={-W / 2} width={W} height={W} /></clipPath>
    </defs>
    <g clip-path="url(#cadre)">
      {#each Array.from({ length: R * 2 + 1 }, (_, i) => i - R) as k}
        <line x1={px(k)} y1={-W / 2} x2={px(k)} y2={W / 2} class="grille0" />
        <line x1={-W / 2} y1={py(k)} x2={W / 2} y2={py(k)} class="grille0" />
      {/each}
      <path d={lignes} class="grille" />
      <polygon points={carre} class="carre" class:inverse={detT < 0} />
      {#if montrerPropres && !masques.has('propres') && !masques.has('det') && t > 0.98}
        {#each propres as p}
          <line x1={px(-p.v[0] * 20)} y1={py(-p.v[1] * 20)} x2={px(p.v[0] * 20)} y2={py(p.v[1] * 20)} class="propre" />
          <text x={px(p.v[0] * 3.6) + 6} y={py(p.v[1] * 3.6) - 6} class="etiq propre-t">λ = {fmt(p.l)}</text>
        {/each}
      {/if}
      <line x1={-W / 2} y1="0" x2={W / 2} y2="0" class="axe" />
      <line x1="0" y1={-W / 2} x2="0" y2={W / 2} class="axe" />
      {#each vecteurs as v}
        {@const [x, y] = app(M, Number(v[0]), Number(v[1]))}
        <path d={fleche(x, y)} class="vec v-extra" />
        <text x={px(x) + 6} y={py(y) - 6} class="etiq">({fmt(v[0])}, {fmt(v[1])}) ↦ ({fmt(x)}, {fmt(y)})</text>
      {/each}
      <path d={fleche(M[0][0], M[1][0])} class="vec v-i" />
      <path d={fleche(M[0][1], M[1][1])} class="vec v-j" />
      {#if editable}
        <circle cx={px(M[0][0])} cy={py(M[1][0])} r="18" class="poignee p-i" use:bloquerDefilement role="slider" aria-label="Glisser î (première colonne)" aria-valuenow={a} tabindex="-1" onpointerdown={(e) => { prise = 'i'; (e.target as Element).setPointerCapture?.(e.pointerId); }} />
        <circle cx={px(M[0][1])} cy={py(M[1][1])} r="18" class="poignee p-j" use:bloquerDefilement role="slider" aria-label="Glisser ĵ (deuxième colonne)" aria-valuenow={b} tabindex="-1" onpointerdown={(e) => { prise = 'j'; (e.target as Element).setPointerCapture?.(e.pointerId); }} />
      {/if}
      <text x={px(M[0][0]) + 10} y={py(M[1][0]) + 16} class="etiq i">î</text>
      <text x={px(M[0][1]) + 10} y={py(M[1][1]) - 8} class="etiq j">ĵ</text>
    </g>
  </svg>

  <div class="panneau">
    <div class="matrice" aria-label="Matrice A">
      <span class="crochet">[</span>
      <div class="cases">
        <input type="number" step="0.25" bind:value={a} disabled={!editable} oninput={() => (t = 1)} class="i" aria-label="a₁₁" />
        <input type="number" step="0.25" bind:value={b} disabled={!editable} oninput={() => (t = 1)} class="j" aria-label="a₁₂" />
        <input type="number" step="0.25" bind:value={c} disabled={!editable} oninput={() => (t = 1)} class="i" aria-label="a₂₁" />
        <input type="number" step="0.25" bind:value={d} disabled={!editable} oninput={() => (t = 1)} class="j" aria-label="a₂₂" />
      </div>
      <span class="crochet">]</span>
    </div>
    <div class="ligne">
      <button class="bouton petit" onclick={jouer}>▶ Rejouer I → A</button>
      <input type="range" min="0" max="1" step="0.01" bind:value={t} aria-label="Interpolation" />
    </div>
    <dl>
      <dt>det A</dt>
      <dd>
        {#if masques.has('det')}<button class="reveler" onclick={() => reveler('det')}>prédis, puis révèle</button>
        {:else}<strong>{fmt(det)}</strong> <span class="muet">{det === 0 ? '· le plan est écrasé' : det < 0 ? '· orientation renversée' : ''}</span>{/if}
      </dd>
      <dt>trace</dt>
      <dd>{fmt(tr)}</dd>
      <dt>valeurs propres</dt>
      <dd>
        {#if masques.has('valeurs') || masques.has('propres') || masques.has('det')}<button class="reveler" onclick={() => { reveler('valeurs'); reveler('propres'); }}>prédis, puis révèle</button>
        {:else if valeurs}{valeurs.map(fmt).join(' ; ')}
        {:else}{fmt(tr / 2)} ± {fmt(Math.sqrt(-disc) / 2)}i <span class="muet">· rotation : aucune droite fixe</span>{/if}
      </dd>
    </dl>
    <p class="muet petit-texte">Glisse les pointes de <span class="ci">î</span> et <span class="cj">ĵ</span> : ce sont les colonnes de A. L'aire du carré coloré vaut |det A|.</p>
  </div>
</div>

<style>
  .sim {
    /* î en vert mousse, ĵ en rouge de la robe : lisibles sur parchemin comme à la chandelle */
    --vi: color-mix(in srgb, var(--f-solide) 85%, var(--encre));
    --vj: var(--sceau);
    display: flex;
    gap: 1rem;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .plan {
    flex: 1 1 340px;
    max-width: 560px;
    aspect-ratio: 1;
    background: var(--surface);
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    /* la page défile au doigt ; seules les poignées de î et ĵ captent le geste */
    touch-action: pan-y pinch-zoom;
    user-select: none;
    -webkit-user-select: none;
  }
  .grille0 {
    stroke: var(--bord);
    stroke-width: 1;
  }
  .grille {
    stroke: color-mix(in srgb, var(--accent) 45%, transparent);
    stroke-width: 1.2;
    fill: none;
  }
  .axe {
    stroke: var(--encre-3);
    stroke-width: 1.4;
  }
  .carre {
    fill: color-mix(in srgb, var(--or) 28%, transparent);
    stroke: var(--or);
    stroke-width: 1.5;
  }
  .carre.inverse {
    fill: color-mix(in srgb, var(--danger) 25%, transparent);
    stroke: var(--danger);
  }
  .propre {
    stroke: var(--f-maitrisee);
    stroke-width: 2;
    stroke-dasharray: 6 5;
  }
  .vec {
    fill: none;
    stroke-width: 3.2;
    stroke-linecap: round;
  }
  .v-i {
    stroke: var(--vi);
  }
  .v-j {
    stroke: var(--vj);
  }
  .v-extra {
    stroke: var(--or);
    stroke-width: 2.4;
  }
  .poignee {
    fill: transparent;
    stroke: transparent;
    cursor: grab;
    touch-action: none;
  }
  .poignee:hover {
    fill: color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .etiq {
    font-size: 13px;
    fill: var(--encre-2);
    paint-order: stroke;
    stroke: var(--surface);
    stroke-width: 3px;
  }
  .etiq.i {
    fill: var(--vi);
    font-weight: 700;
  }
  .etiq.j {
    fill: var(--vj);
    font-weight: 700;
  }
  .propre-t {
    fill: var(--f-maitrisee);
    font-weight: 600;
  }
  .panneau {
    flex: 1 1 220px;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
  .matrice {
    display: flex;
    align-items: center;
    gap: 0.2rem;
  }
  .crochet {
    font-size: 3.6rem;
    font-weight: 200;
    line-height: 1;
    color: var(--encre-3);
  }
  .cases {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.35rem;
  }
  .cases input {
    width: 4.6rem;
    padding: 0.35rem;
    text-align: center;
    border-radius: 6px;
    border: 1px solid var(--bord-fort);
    background: var(--surface);
    font-family: var(--police-mono);
  }
  .cases input.i {
    border-left: 3px solid var(--vi);
  }
  .cases input.j {
    border-left: 3px solid var(--vj);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.35rem 0.8rem;
    margin: 0;
  }
  dt {
    color: var(--encre-3);
    font-size: 0.88rem;
  }
  dd {
    margin: 0;
    font-family: var(--police-mono);
  }
  .reveler {
    border: 1px dashed var(--accent);
    background: var(--accent-doux);
    color: var(--accent-encre);
    border-radius: 5px;
    padding: 0.1rem 0.5rem;
    cursor: pointer;
    font-family: var(--police);
    font-size: 0.85rem;
  }
  .ci {
    color: var(--vi);
    font-weight: 700;
  }
  .cj {
    color: var(--vj);
    font-weight: 700;
  }
  input[type='range'] {
    flex: 1;
  }
</style>
