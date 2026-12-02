<script lang="ts">
  import { untrack } from 'svelte';
  // Réseau de Hopfield : W = (1/N) Σ ξξᵀ (diagonale nulle), s ∈ {−1, +1}, E = −½ sᵀWs.
  import { onDestroy } from 'svelte';
  import { fmt } from './outils.ts';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);

  const defaut = [
    ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
    ['..#..', '..#..', '#####', '..#..', '..#..']
  ];
  const brut: string[][] = Array.isArray(params.motifs) && params.motifs.length ? params.motifs : defaut;
  const cote = Math.max(3, Math.min(16, Number(params.cote) || brut[0]?.length || 5));
  const N = cote * cote;
  const motifs = brut.map((lignes) => {
    const v = new Array(N).fill(-1);
    lignes.slice(0, cote).forEach((l, r) => [...String(l)].slice(0, cote).forEach((ch, c) => (v[r * cote + c] = ch === '#' || ch === '1' || ch === 'X' ? 1 : -1)));
    return v;
  });
  const synchrone = params.mise_a_jour === 'synchrone';
  let bruit = $state(Number(params.bruit ?? 0.25));

  // poids (règle de Hebb)
  const W = Array.from({ length: N }, () => new Float64Array(N));
  for (const m of motifs) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (i !== j) W[i][j] += (m[i] * m[j]) / N;

  let s = $state(bruiter(motifs[0], bruit));
  let energies = $state<number[]>([]);
  let dernier = $state(-1);
  let enMarche = $state(false);
  let dessin = $state(false);
  let minuteur: ReturnType<typeof setInterval> | null = null;

  function bruiter(m: number[], p: number) {
    return m.map((x) => (Math.random() < p ? -x : x));
  }
  const energie = (v: number[]) => {
    let e = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) e += W[i][j] * v[i] * v[j];
    return -0.5 * e;
  };
  const recouvrement = (v: number[], m: number[]) => v.reduce((a, x, i) => a + x * m[i], 0) / N;

  function pas() {
    if (synchrone) {
      s = s.map((_, i) => (W[i].reduce((a, w, j) => a + w * s[j], 0) >= 0 ? 1 : -1));
      dernier = -1;
    } else {
      const i = Math.floor(Math.random() * N);
      const h = W[i].reduce((a, w, j) => a + w * s[j], 0);
      const nv = h >= 0 ? 1 : -1;
      if (nv !== s[i]) s[i] = nv;
      dernier = i;
    }
    energies = [...energies.slice(-299), energie(s)];
  }
  const stable = $derived(s.every((x, i) => (W[i].reduce((a, w, j) => a + w * s[j], 0) >= 0 ? 1 : -1) === x));
  function lancer() {
    if (minuteur) return arreter();
    enMarche = true;
    minuteur = setInterval(() => {
      for (let k = 0; k < (synchrone ? 1 : 3); k++) pas();
      if (stable) arreter();
    }, synchrone ? 400 : 40);
  }
  function arreter() {
    if (minuteur) clearInterval(minuteur);
    minuteur = null;
    enMarche = false;
  }
  function reinit(m: number[]) {
    arreter();
    s = bruiter(m, bruit);
    energies = [energie(s)];
    dernier = -1;
  }
  energies = [energie(s)];
  onDestroy(arreter);

  // Dessin au doigt ou à la souris : chaque cellule traversée par le trait bascule une fois.
  let trace: Set<number> | null = null;
  const celluleSous = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-i]');
    return el ? Number(el.dataset.i) : -1;
  };
  function basculerCellule(i: number) {
    if (i < 0 || !trace || trace.has(i)) return;
    trace.add(i);
    s[i] = -s[i];
  }
  function debutTrait(e: PointerEvent) {
    if (!dessin || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    arreter();
    trace = new Set();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    basculerCellule(celluleSous(e));
  }
  function suiteTrait(e: PointerEvent) {
    if (trace) basculerCellule(celluleSous(e));
  }
  function finTrait() {
    if (!trace) return;
    trace = null;
    energies = [...energies, energie(s)];
  }

  const eMin = $derived(Math.min(...energies, ...motifs.map(energie)));
  const eMax = $derived(Math.max(...energies) + 0.01);
</script>

<div class="sim">
  <div class="haut">
    <div
      class="reseau"
      class:dessin
      style="grid-template-columns: repeat({cote}, 1fr)"
      role="grid"
      aria-label="État du réseau"
      tabindex="-1"
      onpointerdown={debutTrait}
      onpointermove={suiteTrait}
      onpointerup={finTrait}
      onpointercancel={finTrait}
    >
      {#each s as x, i}
        <button
          class="cellule"
          class:on={x === 1}
          class:recent={i === dernier}
          aria-label="Neurone {i}"
          data-i={i}
          onclick={(e) => { if (dessin && e.detail === 0) { s[i] = -s[i]; energies = [...energies, energie(s)]; } }}
        ></button>
      {/each}
    </div>
    <div class="cote">
      <p class="muet petit-texte">Motifs mémorisés · recouvrement m = sᵀξ/N</p>
      <div class="motifs">
        {#each motifs as m, k}
          {@const r = recouvrement(s, m)}
          <button class="motif" onclick={() => reinit(m)} title="Repartir de ce motif bruité">
            <div class="mini" style="grid-template-columns: repeat({cote}, 1fr)">{#each m as x}<span class:on={x === 1}></span>{/each}</div>
            <span class="mono petit-texte" class:atteint={r > 0.99} class:inverse={r < -0.99}>m = {fmt(r, 2)}</span>
          </button>
        {/each}
      </div>
      <p class="petit-texte">Énergie <strong class="mono">{fmt(energie(s))}</strong> {#if stable}<span class="etiquette forge forge-solide">état stable</span>{/if}</p>
      <svg viewBox="0 0 300 80" class="courbe" role="img" aria-label="Énergie au fil des mises à jour">
        <path d={energies.map((e, k) => `${k ? 'L' : 'M'}${(k / Math.max(1, energies.length - 1)) * 300},${76 - ((e - eMin) / (eMax - eMin || 1)) * 72}`).join('')} />
      </svg>
    </div>
  </div>
  <div class="ligne commandes">
    <button class="bouton petit principal" onclick={lancer}>{enMarche ? '❚❚ Pause' : '▶ Converger'}</button>
    <button class="bouton petit" onclick={pas} disabled={enMarche}>Un pas {synchrone ? '(synchrone)' : '(un neurone)'}</button>
    <button class="bouton petit" onclick={() => reinit(motifs[Math.floor(Math.random() * motifs.length)])}>Bruiter un motif</button>
    <button class="bouton petit" onclick={() => { arreter(); s = s.map(() => (Math.random() < 0.5 ? 1 : -1)); energies = [energie(s)]; }}>Au hasard</button>
    <button class="bouton petit" class:actif={dessin} onclick={() => (dessin = !dessin)}>✎ Dessiner</button>
    <label class="ligne petit-texte">Bruit <input type="range" min="0" max="0.5" step="0.01" bind:value={bruit} /> {Math.round(bruit * 100)} %</label>
  </div>
  <p class="muet petit-texte">
    {motifs.length} motif{motifs.length > 1 ? 's' : ''} pour {N} neurones (capacité ≈ 0,14·N = {Math.floor(0.14 * N)}). Chaque mise à jour asynchrone ne peut que faire baisser l'énergie : le réseau glisse vers un creux, un souvenir.
  </p>
</div>

<style>
  .sim {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  .haut {
    display: flex;
    gap: 1.2rem;
    flex-wrap: wrap;
  }
  .reseau {
    display: grid;
    gap: 3px;
    width: min(320px, 100%);
    aspect-ratio: 1;
    padding: 6px;
    background: var(--surface-2);
    border-radius: var(--r-petit);
  }
  /* En mode dessin seulement, le doigt dessine au lieu de faire défiler la page */
  .reseau.dessin {
    touch-action: none;
    outline: 2px dashed color-mix(in srgb, var(--accent) 60%, transparent);
    outline-offset: 2px;
  }
  .cellule {
    border: none;
    border-radius: 3px;
    background: var(--fond-2);
    padding: 0;
    cursor: crosshair;
    transition: background 0.12s;
  }
  .cellule.on {
    background: var(--accent);
  }
  .cellule.recent {
    outline: 2px solid var(--or);
  }
  .cote {
    flex: 1;
    min-width: 220px;
  }
  .motifs {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .motif {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2rem;
    padding: 0.35rem;
    border: 1px solid var(--bord);
    border-radius: 6px;
    background: var(--surface);
    cursor: pointer;
  }
  .mini {
    display: grid;
    gap: 1px;
    width: 54px;
    aspect-ratio: 1;
  }
  .mini span {
    background: var(--fond-2);
  }
  .mini span.on {
    background: var(--encre-2);
  }
  .atteint {
    color: var(--ok);
    font-weight: 700;
  }
  .inverse {
    color: var(--f-fragile);
  }
  .courbe {
    width: 100%;
    max-width: 360px;
    background: var(--surface);
    border: 1px solid var(--bord);
    border-radius: 6px;
  }
  .courbe path {
    fill: none;
    stroke: var(--f-fragile);
    stroke-width: 1.6;
  }
  .commandes {
    flex-wrap: wrap;
  }
  .bouton.actif {
    background: var(--accent-doux);
    border-color: var(--accent);
  }
</style>
