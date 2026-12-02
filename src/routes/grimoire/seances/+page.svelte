<script lang="ts">
  import { dateLongue } from '#lib/client/api.ts';
  let { data } = $props();
</script>

<div class="page">
  {#each data.seances as s (s.slug)}
    <a class="seance carte" href="/grimoire/s/{s.slug}">
      <div class="ligne">
        <span class="etiquette">{s.type || 'séance'}</span>
        <span class="muet petit-texte">{dateLongue(s.date)}</span>
        <span class="espace"></span>
        <span class="muet petit-texte">{s.notions.length} notion{s.notions.length > 1 ? 's' : ''}</span>
      </div>
      <h2>{s.sujet}</h2>
      {#if s.quete}<p class="quete">« {s.quete} »</p>{/if}
      {#if s.retour}<p class="muet petit-texte">Ton retour : {s.retour}</p>{/if}
    </a>
  {:else}
    <p class="vide">Pas encore de séance. Merlin écrit un journal à la fin de chaque leçon et de chaque forge.</p>
  {/each}
</div>

<style>
  .page {
    max-width: 860px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  .seance {
    display: block;
    padding: 0.9rem 1.1rem;
    text-decoration: none;
    color: var(--encre);
  }
  .seance:hover {
    border-color: var(--accent);
  }
  h2 {
    margin: 0.4rem 0 0.2rem;
  }
  .quete {
    margin: 0.2rem 0;
    font-family: var(--police-titre);
    font-style: italic;
    color: var(--encre-2);
  }
</style>
