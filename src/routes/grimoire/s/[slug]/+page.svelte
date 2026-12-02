<script lang="ts">
  import FichierEditable from '#lib/components/FichierEditable.svelte';
  let { data } = $props();
  const existants = $derived(new Set(Object.keys(data.existants)));
  const titres = $derived(data.existants);
</script>

<div class="page">
  <p class="muet petit-texte"><a href="/grimoire/seances">Séances</a> / {data.seance.slug}</p>
  <article class="carte"><FichierEditable f={data.seance.chemin} {existants} {titres} /></article>
</div>

<style>
  .page {
    max-width: 860px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
    width: 100%;
  }
  article {
    padding: 1.2rem 1.4rem;
  }
</style>
