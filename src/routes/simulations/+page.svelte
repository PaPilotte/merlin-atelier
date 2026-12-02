<script lang="ts">
  import Icone from '#lib/components/Icone.svelte';
  import { dateRelative } from '#lib/client/api.ts';
  let { data } = $props();
  let filtre = $state('');
  const titres = $derived(Object.fromEntries(data.composants.map((c) => [c.nom, c.titre])));
  const liste = $derived(data.simulations.filter((s) => !filtre || (filtre === 'html' ? s.mode === 'html' : s.composant === filtre)));
</script>

<div class="page">
  <header class="ligne">
    <h1>Simulations</h1>
    <span class="espace"></span>
    <a class="bouton principal" href="/simulations/nouvelle"><Icone nom="plus" /> Nouvelle</a>
  </header>
  <p class="muet">Créées par Merlin pendant les leçons (ou par toi), enregistrées dans <span class="mono">~/grimoire/simulations/</span>. Chacune sert à prédire, puis à vérifier.</p>

  <div class="puces">
    <button class="puce" class:on={!filtre} onclick={() => (filtre = '')}>Toutes</button>
    {#each data.composants as c}<button class="puce" class:on={filtre === c.nom} onclick={() => (filtre = c.nom)}>{c.titre}</button>{/each}
    <button class="puce" class:on={filtre === 'html'} onclick={() => (filtre = 'html')}>HTML libre</button>
  </div>

  <div class="grille">
    {#each liste as s (s.slug)}
      <a class="sim carte" href="/simulations/{s.slug}">
        <span class="etiquette">{s.mode === 'html' ? 'HTML libre' : titres[s.composant ?? ''] ?? s.composant}</span>
        <h2>{s.titre}</h2>
        {#if s.description}<p class="muet petit-texte">{s.description}</p>{/if}
        <span class="muet petit-texte pied">{s.auteur === 'merlin' ? 'Merlin' : 'Toi'} · {dateRelative(s.cree)}{s.notions.length ? ` · ${s.notions.length} notion${s.notions.length > 1 ? 's' : ''}` : ''}</span>
      </a>
    {:else}
      <div class="vide carte">
        <p>Aucune simulation pour l'instant.</p>
        <p class="petit-texte">En leçon, Merlin en crée avec l'outil <span class="mono">mcp_atelier_simulation_creer</span>. Tu peux aussi en composer une toi-même.</p>
      </div>
    {/each}
  </div>

  <h2 class="sous">Composants disponibles</h2>
  <div class="grille">
    {#each data.composants as c}
      <a class="sim carte comp" href="/simulations/nouvelle?composant={c.nom}">
        <h3>{c.titre}</h3>
        <p class="petit-texte muet">{c.pour}</p>
      </a>
    {/each}
  </div>
</div>

<style>
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
  }
  h1 {
    margin: 0;
  }
  .puces {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
    margin: 1rem 0;
  }
  @media (max-width: 640px) {
    .puces {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      margin: 0.8rem -0.75rem;
      padding: 0 0.75rem;
    }
    .puce {
      flex-shrink: 0;
      white-space: nowrap;
    }
  }
  .puce {
    padding: 0.2em 0.7em;
    border-radius: 999px;
    border: 1px solid var(--bord);
    background: var(--surface);
    font-size: 0.82rem;
    cursor: pointer;
    color: var(--encre-2);
  }
  .puce.on {
    background: var(--accent-doux);
    border-color: var(--accent);
    color: var(--accent-encre);
  }
  .grille {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 0.8rem;
  }
  .sim {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 1rem;
    text-decoration: none;
    color: var(--encre);
    align-items: flex-start;
  }
  .sim:hover {
    border-color: var(--accent);
  }
  .sim h2 {
    margin: 0.3rem 0 0;
    font-size: 1.1rem;
  }
  .sim p {
    margin: 0;
  }
  .pied {
    margin-top: auto;
    padding-top: 0.4rem;
  }
  .sous {
    margin-top: 2.2rem;
  }
  .comp h3 {
    margin: 0;
  }
  .vide {
    grid-column: 1 / -1;
  }
</style>
