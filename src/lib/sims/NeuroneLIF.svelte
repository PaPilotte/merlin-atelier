<script lang="ts">
  import { untrack } from 'svelte';
  // Neurone intègre-et-tire à fuite : τ·dV/dt = −(V − V_repos) + R·I(t)
  import { essayerCompiler } from '#lib/shared/expr.ts';
  import { graduations, fmt } from './outils.ts';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);
  const n = (k: string, d: number) => (params[k] == null ? d : Number(params[k]));

  let tau = $state(n('tau_ms', 20));
  let R = $state(n('resistance_mohm', 10));
  let I = $state(n('courant_na', 1.8));
  let seuil = $state(n('seuil_mv', -50));
  let repos = $state(n('repos_mv', -65));
  let reset = $state(n('reset_mv', -70));
  let refr = $state(n('refractaire_ms', 2));
  let bruit = $state(n('bruit', 0));
  let duree = $state(n('duree_ms', 200));
  let courantSrc = $state(String(params.courant ?? ''));
  let graine = $state(1);

  const courantC = $derived(courantSrc.trim() ? essayerCompiler(courantSrc, 'math') : null);

  function rng(s: number) {
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }
  function gauss(r: () => number) {
    return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
  }

  function simuler(Ival: number, T: number, avecBruit: boolean) {
    const dt = 0.1;
    const N = Math.round(T / dt);
    const V = new Float32Array(N);
    const Is = new Float32Array(N);
    const pics: number[] = [];
    let v = repos;
    let refrac = 0;
    const r = rng(graine);
    for (let k = 0; k < N; k++) {
      const t = k * dt;
      let i = Ival;
      if (courantC && !('erreur' in courantC)) {
        try {
          i = courantC.eval({ t, I: Ival });
        } catch {
          i = 0;
        }
      }
      if (avecBruit && bruit > 0) i += bruit * gauss(r);
      Is[k] = i;
      if (refrac > 0) {
        refrac -= dt;
        v = reset;
      } else {
        v += (dt / tau) * (-(v - repos) + R * i);
        if (v >= seuil) {
          pics.push(t);
          V[k] = 20; // le pic (dessiné)
          v = reset;
          refrac = refr;
          continue;
        }
      }
      V[k] = v;
    }
    return { V, Is, pics, dt };
  }

  const sortie = $derived(simuler(I, duree, true));
  const frequence = $derived(sortie.pics.length > 1 ? 1000 / ((sortie.pics.at(-1)! - sortie.pics[0]) / (sortie.pics.length - 1)) : 0);
  const rheobase = $derived((seuil - repos) / R);
  // courbe f–I (sans bruit)
  const fI = $derived.by(() => {
    const out: [number, number][] = [];
    const imax = Math.max(4, rheobase * 3);
    for (let k = 0; k <= 30; k++) {
      const i = (imax * k) / 30;
      const s = simuler(i, 500, false);
      out.push([i, s.pics.length > 1 ? 1000 / ((s.pics.at(-1)! - s.pics[0]) / (s.pics.length - 1)) : 0]);
    }
    return out;
  });

  const L = 640;
  const H = 260;
  const M = { g: 42, d: 10, h: 10, b: 26 };
  const vmin = $derived(Math.min(reset, repos) - 8);
  const vmax = 25;
  const sx = (t: number) => M.g + (t / duree) * (L - M.g - M.d);
  const sy = (v: number) => M.h + ((vmax - v) / (vmax - vmin)) * (H - M.h - M.b);
  const cheminV = $derived.by(() => {
    const pas = Math.max(1, Math.floor(sortie.V.length / 1200));
    let d = '';
    for (let k = 0; k < sortie.V.length; k += pas) d += `${k ? 'L' : 'M'}${sx(k * sortie.dt).toFixed(1)},${sy(sortie.V[k]).toFixed(1)}`;
    return d;
  });
  const Imax = $derived(Math.max(0.5, ...Array.from(sortie.Is).map(Math.abs)) * 1.2);
  const cheminI = $derived.by(() => {
    const pas = Math.max(1, Math.floor(sortie.Is.length / 600));
    let d = '';
    for (let k = 0; k < sortie.Is.length; k += pas) d += `${k ? 'L' : 'M'}${sx(k * sortie.dt).toFixed(1)},${(60 - (sortie.Is[k] / Imax) * 26).toFixed(1)}`;
    return d;
  });
  const fmax = $derived(Math.max(10, ...fI.map((p) => p[1])) * 1.1);
  const iMaxFI = $derived(fI.at(-1)![0]);
</script>

<div class="sim">
  <svg viewBox="0 0 {L} {H}" role="img" aria-label="Potentiel de membrane">
    {#each graduations(0, duree, 8) as t}
      <line x1={sx(t)} x2={sx(t)} y1={M.h} y2={H - M.b} class="g" />
      <text x={sx(t)} y={H - 8} class="t" text-anchor="middle">{t} ms</text>
    {/each}
    {#each graduations(vmin, vmax, 5) as v}
      <text x={M.g - 5} y={sy(v) + 4} class="t" text-anchor="end">{v}</text>
      <line x1={M.g} x2={L - M.d} y1={sy(v)} y2={sy(v)} class="g" />
    {/each}
    <line x1={M.g} x2={L - M.d} y1={sy(seuil)} y2={sy(seuil)} class="seuil" />
    <text x={L - M.d - 4} y={sy(seuil) - 5} class="t seuil-t" text-anchor="end">seuil {seuil} mV</text>
    <line x1={M.g} x2={L - M.d} y1={sy(repos)} y2={sy(repos)} class="repos" />
    <path d={cheminV} class="v" />
  </svg>
  <svg viewBox="0 0 {L} 70" class="courant" role="img" aria-label="Courant injecté">
    <text x={M.g - 5} y="40" class="t" text-anchor="end">I(t)</text>
    <line x1={M.g} x2={L - M.d} y1="60" y2="60" class="g" />
    <path d={cheminI} class="i" />
  </svg>

  <div class="mesures">
    <div><span class="muet">Pics</span><strong>{sortie.pics.length}</strong></div>
    <div><span class="muet">Fréquence</span><strong>{fmt(frequence)} Hz</strong></div>
    <div title="Courant minimal pour atteindre le seuil (sans bruit) : (V_seuil − V_repos) / R"><span class="muet">Rhéobase</span><strong>{fmt(rheobase)} nA</strong></div>
    <div title="V stationnaire si on ne tirait jamais"><span class="muet">V∞ = V_repos + R·I</span><strong>{fmt(repos + R * I)} mV</strong></div>
  </div>

  <div class="reglages">
    <label><span>Courant I <small>{fmt(I)} nA</small></span><input type="range" min="0" max={Math.max(5, rheobase * 3)} step="0.05" bind:value={I} /></label>
    <label><span>τ <small>{tau} ms</small></span><input type="range" min="2" max="100" step="1" bind:value={tau} /></label>
    <label><span>R <small>{R} MΩ</small></span><input type="range" min="1" max="40" step="0.5" bind:value={R} /></label>
    <label><span>Seuil <small>{seuil} mV</small></span><input type="range" min="-60" max="-30" step="1" bind:value={seuil} /></label>
    <label><span>Réfractaire <small>{refr} ms</small></span><input type="range" min="0" max="20" step="0.5" bind:value={refr} /></label>
    <label><span>Bruit <small>{bruit} nA</small></span><input type="range" min="0" max="3" step="0.05" bind:value={bruit} /></label>
    <label><span>Durée <small>{duree} ms</small></span><input type="range" min="50" max="1000" step="10" bind:value={duree} /></label>
    <label class="large"><span>I(t) (optionnel, en nA ; variables t et I)</span><input class="champ mono" bind:value={courantSrc} placeholder="ex. I*heaviside(t-50)*heaviside(150-t)" spellcheck="false" /></label>
    {#if courantC && 'erreur' in courantC}<p class="err petit-texte">{courantC.erreur}</p>{/if}
    {#if bruit > 0}<button class="bouton petit" onclick={() => graine++}>Nouveau tirage du bruit</button>{/if}
    <span class="muet petit-texte">Repos {repos} mV · remise {reset} mV</span>
  </div>

  <details>
    <summary class="petit-texte">Courbe fréquence–courant (f–I)</summary>
    <svg viewBox="0 0 {L} 200" role="img" aria-label="Courbe f-I">
      {#each graduations(0, iMaxFI, 6) as i}<text x={M.g + (i / iMaxFI) * (L - M.g - M.d)} y="195" class="t" text-anchor="middle">{fmt(i)} nA</text>{/each}
      {#each graduations(0, fmax, 4) as f}<text x={M.g - 5} y={180 - (f / fmax) * 170 + 4} class="t" text-anchor="end">{fmt(f)}</text><line x1={M.g} x2={L - M.d} y1={180 - (f / fmax) * 170} y2={180 - (f / fmax) * 170} class="g" />{/each}
      <path d={fI.map(([i, f], k) => `${k ? 'L' : 'M'}${M.g + (i / iMaxFI) * (L - M.g - M.d)},${180 - (f / fmax) * 170}`).join('')} class="v" />
      <circle cx={M.g + (Math.min(I, iMaxFI) / iMaxFI) * (L - M.g - M.d)} cy={180 - (frequence / fmax) * 170} r="5" class="pt" />
    </svg>
  </details>
</div>

<style>
  .sim {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  svg {
    width: 100%;
    background: var(--surface);
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
  }
  .courant {
    margin-top: -0.3rem;
  }
  .g {
    stroke: var(--bord);
  }
  .t {
    font-size: 11px;
    fill: var(--encre-3);
  }
  .seuil {
    stroke: var(--f-fragile);
    stroke-dasharray: 5 4;
  }
  .seuil-t {
    fill: var(--f-fragile);
  }
  .repos {
    stroke: var(--encre-3);
    stroke-dasharray: 2 4;
  }
  .v {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
  }
  .i {
    fill: none;
    stroke: var(--or);
    stroke-width: 1.6;
  }
  .pt {
    fill: var(--f-fragile);
  }
  .mesures {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
    gap: 0.5rem;
  }
  .mesures div {
    display: flex;
    flex-direction: column;
    padding: 0.4rem 0.6rem;
    background: var(--surface-2);
    border-radius: 6px;
    font-size: 0.82rem;
  }
  .mesures strong {
    font-family: var(--police-mono);
    font-size: 1.05rem;
  }
  .reglages {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 0.4rem 1rem;
    align-items: end;
  }
  .reglages label {
    display: flex;
    flex-direction: column;
    font-size: 0.85rem;
  }
  .reglages label span {
    display: flex;
    justify-content: space-between;
  }
  .reglages small {
    font-family: var(--police-mono);
    color: var(--encre-2);
  }
  .large {
    grid-column: 1 / -1;
  }
  .err {
    color: var(--danger);
    margin: 0;
  }
  details svg {
    margin-top: 0.4rem;
  }
</style>
