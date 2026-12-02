<script lang="ts">
  import Markdown from '#lib/components/Markdown.svelte';
  import { dateRelative } from '#lib/client/api.ts';
  let { data } = $props();
  const merlin = $derived(data.skills.filter((s) => s.merlin));
  const autres = $derived(data.skills.filter((s) => !s.merlin));
  let voirAutres = $state(false);
</script>

<div class="page">
  <h1>Skills</h1>
  <p class="muet">Les savoir-faire de Merlin, tels que Hermes les charge. Ils ne se réécrivent pas tout seuls : Merlin note ses idées, et c'est toi qui décides.</p>

  {#if data.idees}
    <section class="carte idees">
      <h2>Idées de Merlin pour ses skills</h2>
      <Markdown source={data.idees} />
      <a class="petit-texte" href="/memoire?f=ajustements.md">Dans ajustements.md →</a>
    </section>
  {/if}

  <div class="grille">
    {#each merlin as s (s.rel)}
      <a class="skill carte" href="/skills/{s.rel}">
        <div class="ligne"><h2>{s.nom}</h2><span class="espace"></span>{#if s.version}<span class="etiquette">v{s.version}</span>{/if}</div>
        <p>{s.description}</p>
        <div class="ligne pied">
          {#each s.lies as l}<span class="etiquette lie">{l}</span>{/each}
          <span class="espace"></span>
          <span class="muet petit-texte">{s.lignes} lignes · {dateRelative(new Date(s.modifie).toISOString())}</span>
        </div>
      </a>
    {/each}
  </div>

  {#if autres.length}
    <button class="bouton petit discret autres" onclick={() => (voirAutres = !voirAutres)}>{voirAutres ? 'Masquer' : 'Voir'} les {autres.length} autres skills du profil</button>
    {#if voirAutres}
      <div class="grille">
        {#each autres as s (s.rel)}
          <a class="skill carte petit" href="/skills/{s.rel}"><h3>{s.nom}</h3><p class="petit-texte muet">{s.description.slice(0, 180)}</p></a>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
  }
  .idees {
    padding: 1rem 1.2rem;
    margin: 1rem 0;
    border-left: 4px solid var(--or);
  }
  .grille {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(330px, 100%), 1fr));
    gap: 0.8rem;
    margin-top: 1rem;
  }
  .skill {
    display: flex;
    flex-direction: column;
    padding: 1rem 1.1rem;
    text-decoration: none;
    color: var(--encre);
  }
  .skill:hover {
    border-color: var(--accent);
  }
  .skill h2 {
    margin: 0;
    font-family: var(--police-mono);
    font-size: 1rem;
  }
  .skill p {
    font-size: 0.9rem;
    color: var(--encre-2);
    flex: 1;
  }
  .pied {
    flex-wrap: wrap;
  }
  .lie {
    font-family: var(--police-mono);
    font-size: 0.7rem;
  }
  .autres {
    margin-top: 1.5rem;
  }
</style>
