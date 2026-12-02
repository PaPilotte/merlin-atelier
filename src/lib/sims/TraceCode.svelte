<script lang="ts">
  import { untrack } from 'svelte';
  // Trace d'exécution pas à pas. En mode prédiction, chaque pas se fait en deux temps :
  // d'abord la ligne s'allume et les valeurs qui vont changer sont cachées (« ? »), puis on révèle.
  import { rendre } from '#lib/markdown.ts';

  let { params: entree = {} }: { params?: Record<string, any> } = $props();
  // Lu une seule fois : SimulationVue remonte le composant quand les paramètres changent.
  const params = untrack(() => entree);
  type Etape = { ligne: number; variables?: Record<string, unknown>; sortie?: string; note?: string };
  const code = String(params.code ?? '');
  const langage = String(params.langage ?? 'python');
  const etapes: Etape[] = Array.isArray(params.etapes) ? params.etapes : [];
  const prediction = params.prediction !== false;
  const lignes = code.split('\n');
  const html = rendre('```' + langage + '\n' + code + '\n```');
  const lignesHtml = (() => {
    const m = /<code>([\s\S]*)<\/code>/.exec(html);
    // le surligneur produit des <span> qui peuvent traverser les lignes : on garde le texte échappé ligne à ligne
    return m ? m[1].split('\n') : lignes;
  })();

  let i = $state(-1);
  let revele = $state(true);
  const courante = $derived(i >= 0 ? etapes[i] : null);
  const precedente = $derived(i > 0 ? etapes[i - 1] : null);
  const sorties = $derived(etapes.slice(0, i + (revele ? 1 : 0)).map((e) => e.sortie).filter((s) => s != null && s !== ''));
  const vars = $derived(Object.keys(Object.assign({}, ...etapes.slice(0, Math.max(0, i + 1)).map((e) => e.variables ?? {}))));
  const change = (k: string) => !!courante && JSON.stringify(courante.variables?.[k]) !== JSON.stringify(precedente?.variables?.[k]);
  const montrer = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v));

  function suivant() {
    if (prediction && !revele) {
      revele = true;
      return;
    }
    if (i < etapes.length - 1) {
      i++;
      revele = !prediction;
    }
  }
  function precedent() {
    if (i > -1) i--;
    revele = true;
  }
  function clavier(e: KeyboardEvent) {
    if (e.key === 'ArrowRight' || e.key === ' ') (e.preventDefault(), suivant());
    if (e.key === 'ArrowLeft') (e.preventDefault(), precedent());
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
<div class="sim" tabindex="0" role="application" aria-label="Trace de code : flèches pour avancer" onkeydown={clavier}>
  <div class="code bloc-code">
    <pre>{#each lignesHtml as l, k}<div class="l" class:active={courante?.ligne === k + 1}><span class="num">{k + 1}</span><code>{@html l || ' '}</code></div>{/each}</pre>
  </div>
  <div class="etat">
    <div class="ligne commandes">
      <button class="bouton petit" onclick={precedent} disabled={i < 0}>◀</button>
      <button class="bouton petit principal" onclick={suivant} disabled={i >= etapes.length - 1 && revele}>
        {prediction && !revele ? 'Révéler' : i < 0 ? 'Démarrer' : 'Pas suivant'} ▶
      </button>
      <button class="bouton petit discret" onclick={() => { i = -1; revele = true; }}>↺</button>
      <span class="muet petit-texte">{i + 1} / {etapes.length}</span>
    </div>
    {#if prediction && !revele}<p class="predire">Ligne {courante?.ligne} : prédis les valeurs marquées <strong>?</strong> avant de révéler.</p>{/if}
    <table>
      <thead><tr><th>Variable</th><th>Valeur</th></tr></thead>
      <tbody>
        {#each vars as k}
          <tr class:change={revele && change(k)}>
            <td class="mono">{k}</td>
            <td class="mono">{!revele && change(k) ? '?' : montrer((revele ? courante : precedente)?.variables?.[k])}</td>
          </tr>
        {:else}
          <tr><td colspan="2" class="muet">Aucune variable encore.</td></tr>
        {/each}
      </tbody>
    </table>
    {#if courante?.note && revele}<p class="note">{courante.note}</p>{/if}
    <div class="console mono" aria-label="Sortie">
      {#each sorties as s}<div>{s}</div>{:else}<span class="muet">(sortie vide)</span>{/each}
    </div>
  </div>
</div>

<style>
  .sim {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 1rem;
    outline: none;
  }
  .code pre {
    padding: 0.6rem 0;
  }
  .l {
    display: flex;
    padding: 0 0.8rem 0 0;
    border-left: 3px solid transparent;
  }
  .l.active {
    background: rgb(255 255 255 / 0.09);
    border-left-color: var(--or);
  }
  .num {
    width: 2.6rem;
    text-align: right;
    padding-right: 0.8rem;
    opacity: 0.4;
    user-select: none;
    flex-shrink: 0;
  }
  .etat {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  table {
    border-collapse: collapse;
    width: 100%;
    font-size: 0.9rem;
  }
  th,
  td {
    text-align: left;
    padding: 0.3rem 0.5rem;
    border-bottom: 1px solid var(--bord);
  }
  tr.change td {
    background: var(--or-doux);
  }
  .predire {
    margin: 0;
    padding: 0.4rem 0.6rem;
    background: var(--accent-doux);
    border-radius: 6px;
    font-size: 0.88rem;
  }
  .note {
    margin: 0;
    font-size: 0.88rem;
    color: var(--encre-2);
    font-style: italic;
  }
  .console {
    background: var(--code-fond);
    color: var(--code-encre);
    border-radius: 6px;
    padding: 0.5rem 0.7rem;
    min-height: 3rem;
    font-size: 0.85rem;
    white-space: pre-wrap;
  }
  @media (max-width: 760px) {
    .sim {
      grid-template-columns: 1fr;
    }
  }
</style>
