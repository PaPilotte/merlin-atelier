<script lang="ts">
  import { untrack } from 'svelte';
  import { essayerCompiler, type Compilee } from '#lib/shared/expr.ts';
  import { graduations, fmt, lireCurseurs, PALETTE } from './outils.ts';
  import Curseurs from './Curseurs.svelte';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);

  const exprs: { f: string; nom?: string }[] = (Array.isArray(params.expressions) ? params.expressions : params.f ? [{ f: params.f }] : [{ f: 'sin(x)' }]).map((e: any) =>
    typeof e === 'string' ? { f: e } : e
  );
  let sources = $state(exprs.map((e) => e.f));
  const curseurs = lireCurseurs(params.parametres);
  let valeurs = $state(Object.fromEntries(Object.entries(curseurs).map(([k, c]) => [k, c.valeur])));
  const X: [number, number] = Array.isArray(params.x) ? [Number(params.x[0]), Number(params.x[1])] : [-10, 10];
  const Yfixe: [number, number] | null = Array.isArray(params.y) ? [Number(params.y[0]), Number(params.y[1])] : null;
  const points: number[][] = Array.isArray(params.points) ? params.points : [];

  const L = 640;
  const H = 380;
  const M = { g: 44, d: 14, h: 14, b: 30 };

  const compilees = $derived(sources.map((s) => essayerCompiler(s, 'math')));
  const echant = $derived.by(() =>
    compilees.map((c) => {
      if ('erreur' in c) return [];
      const pts: [number, number][] = [];
      for (let i = 0; i <= 400; i++) {
        const x = X[0] + ((X[1] - X[0]) * i) / 400;
        let y: number;
        try {
          y = (c as Compilee).eval({ ...valeurs, x });
        } catch {
          y = NaN;
        }
        pts.push([x, y]);
      }
      return pts;
    })
  );
  const Y = $derived.by((): [number, number] => {
    if (Yfixe) return Yfixe;
    const ys = echant.flat().map((p) => p[1]).filter((y) => isFinite(y));
    points.forEach((p) => ys.push(Number(p[1])));
    if (!ys.length) return [-1, 1];
    const s = [...ys].sort((a, b) => a - b);
    let lo = s[Math.floor(s.length * 0.01)];
    let hi = s[Math.ceil(s.length * 0.99) - 1];
    if (hi - lo < 1e-6) {
      lo -= 1;
      hi += 1;
    }
    const m = (hi - lo) * 0.08;
    return [lo - m, hi + m];
  });
  const sx = (x: number) => M.g + ((x - X[0]) / (X[1] - X[0])) * (L - M.g - M.d);
  const sy = (y: number) => M.h + ((Y[1] - y) / (Y[1] - Y[0])) * (H - M.h - M.b);

  const chemins = $derived(
    echant.map((pts) => {
      let d = '';
      let ouvert = false;
      for (const [x, y] of pts) {
        if (!isFinite(y) || y < Y[0] - (Y[1] - Y[0]) * 3 || y > Y[1] + (Y[1] - Y[0]) * 3) {
          ouvert = false;
          continue;
        }
        d += `${ouvert ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
        ouvert = true;
      }
      return d;
    })
  );

  let survol = $state<number | null>(null);
  let svg: SVGSVGElement;
  function bouger(e: PointerEvent) {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * L;
    if (x < M.g || x > L - M.d) return (survol = null);
    survol = X[0] + ((x - M.g) / (L - M.g - M.d)) * (X[1] - X[0]);
  }
  const valeurEn = (i: number, x: number) => {
    const c = compilees[i];
    if ('erreur' in c) return NaN;
    try {
      return c.eval({ ...valeurs, x });
    } catch {
      return NaN;
    }
  };
</script>

<div class="sim">
  <svg bind:this={svg} viewBox="0 0 {L} {H}" role="img" aria-label="Graphique" onpointerdown={bouger} onpointermove={bouger} onpointerleave={(e) => e.pointerType === 'mouse' && (survol = null)}>
    {#each graduations(X[0], X[1], 8) as gx}
      <line x1={sx(gx)} x2={sx(gx)} y1={M.h} y2={H - M.b} class="g" />
      <text x={sx(gx)} y={H - M.b + 16} class="t" text-anchor="middle">{fmt(gx)}</text>
    {/each}
    {#each graduations(Y[0], Y[1], 6) as gy}
      <line x1={M.g} x2={L - M.d} y1={sy(gy)} y2={sy(gy)} class="g" />
      <text x={M.g - 6} y={sy(gy) + 4} class="t" text-anchor="end">{fmt(gy)}</text>
    {/each}
    {#if Y[0] < 0 && Y[1] > 0}<line x1={M.g} x2={L - M.d} y1={sy(0)} y2={sy(0)} class="axe" />{/if}
    {#if X[0] < 0 && X[1] > 0}<line x1={sx(0)} x2={sx(0)} y1={M.h} y2={H - M.b} class="axe" />{/if}
    {#each chemins as d, i}<path {d} class="courbe" style="stroke:{PALETTE[i % PALETTE.length]}" />{/each}
    {#each points as p}<circle cx={sx(Number(p[0]))} cy={sy(Number(p[1]))} r="4" class="pt" />{/each}
    {#if survol != null}
      <line x1={sx(survol)} x2={sx(survol)} y1={M.h} y2={H - M.b} class="vis" />
      {#each compilees as _, i}
        {@const y = valeurEn(i, survol)}
        {#if isFinite(y) && y >= Y[0] && y <= Y[1]}<circle cx={sx(survol)} cy={sy(y)} r="4" style="fill:{PALETTE[i % PALETTE.length]}" />{/if}
      {/each}
    {/if}
  </svg>
  <div class="lecture mono petit-texte">
    {#if survol != null}
      x = {fmt(survol)} · {#each compilees as _, i}<span style="color:{PALETTE[i % PALETTE.length]}">{exprs[i]?.nom ?? `f${i + 1}`} = {fmt(valeurEn(i, survol))}</span>{' '}{/each}
    {:else}<span class="muet">Survole ou touche le graphique pour lire les valeurs.</span>{/if}
  </div>
  <div class="exprs">
    {#each sources as _, i}
      <label class="expr">
        <i style="background:{PALETTE[i % PALETTE.length]}"></i>
        <span class="mono">{exprs[i]?.nom ?? `f${i + 1}`}(x) =</span>
        <input class="champ mono" bind:value={sources[i]} spellcheck="false" />
        {#if 'erreur' in compilees[i]}<span class="err petit-texte">{(compilees[i] as { erreur: string }).erreur}</span>{/if}
      </label>
    {/each}
  </div>
  <Curseurs {curseurs} bind:valeurs />
</div>

<style>
  .sim {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  svg {
    width: 100%;
    background: var(--surface);
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    /* glisser à l'horizontale lit les valeurs ; à la verticale, la page défile normalement */
    touch-action: pan-y;
  }
  .g {
    stroke: var(--bord);
  }
  .axe {
    stroke: var(--encre-3);
    stroke-width: 1.3;
  }
  .t {
    font-size: 11px;
    fill: var(--encre-3);
  }
  .courbe {
    fill: none;
    stroke-width: 2.4;
    stroke-linejoin: round;
  }
  .pt {
    fill: var(--encre);
  }
  .vis {
    stroke: var(--encre-3);
    stroke-dasharray: 3 3;
  }
  .lecture {
    min-height: 1.3em;
  }
  .exprs {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .expr {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .expr i {
    width: 12px;
    height: 12px;
    border-radius: 3px;
  }
  .expr .champ {
    flex: 1;
    min-width: 200px;
    padding: 0.3em 0.5em;
  }
  .err {
    color: var(--danger);
    width: 100%;
    padding-left: 1.3rem;
  }
</style>
