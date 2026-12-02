<script lang="ts">
  import FichierEditable from '#lib/components/FichierEditable.svelte';
  import Markdown from '#lib/components/Markdown.svelte';
  let { data } = $props();
  const sansFm = (s: string) => s.replace(/^---\n[\s\S]*?\n---\n?/, '');
</script>

<div class="page">
  <p class="muet petit-texte"><a href="/skills">Skills</a> / {data.skill.dossier}</p>
  <div class="ligne entete">
    <h1 class="mono">{data.skill.nom}</h1>
    {#if data.skill.version}<span class="etiquette">v{data.skill.version}</span>{/if}
  </div>
  <p class="description">{data.skill.description}</p>
  {#if data.skill.lies.length}
    <p class="ligne lies">Lié à :
      {#each data.skill.lies as l}
        {#if data.noms[l]}<a class="etiquette" href="/skills/{data.noms[l]}">{l}</a>{:else}<span class="etiquette">{l}</span>{/if}
      {/each}
    </p>
  {/if}
  <article class="carte">
    {#key data.skill.rel}
      <FichierEditable
        f={data.skill.rel}
        source="profil"
        avertissement="Merlin propose, toi tu décides : modifier un skill change sa façon d'enseigner dès la prochaine session. L'ancienne version est sauvegardée."
      >
        {#snippet lecture(contenu)}<Markdown source={sansFm(contenu)} />{/snippet}
      </FichierEditable>
    {/key}
  </article>
</div>

<style>
  .page {
    max-width: 900px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
  }
  .entete h1 {
    margin: 0;
    font-size: 1.4rem;
  }
  .description {
    color: var(--encre-2);
  }
  .lies {
    flex-wrap: wrap;
    font-size: 0.88rem;
  }
  .lies a {
    text-decoration: none;
    font-family: var(--police-mono);
  }
  article {
    padding: 1.2rem 1.4rem;
  }
</style>
