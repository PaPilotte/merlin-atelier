<script lang="ts">
  let { data } = $props();
</script>

<div class="page">
  <p class="muet petit-texte">
    Ce que Merlin propose ne devient une notion que si tu l'écris dans tes mots et l'organises ici — rien n'est jamais écrit tout seul.
  </p>
  {#if data.attente.length === 0}
    <p class="vide">Aucun brouillon en attente.</p>
  {:else}
    <ul class="liste">
      {#each data.attente as b}
        <li>
          <a class="carte lien" href="/grimoire/brouillons/{b.id}">
            <strong>{b.titrePropose}</strong>
            <span class="muet petit-texte">{b.cours || 'Sans cours'} · proposé {new Date(b.cree).toLocaleString('fr-CA')}</span>
          </a>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .page { max-width: 760px; margin: 0 auto; padding: 1.2rem 1.4rem 3rem; }
  .liste { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
  .lien { display: flex; flex-direction: column; gap: 0.2rem; padding: 0.7rem 0.9rem; text-decoration: none; color: var(--encre); }
  .vide { color: var(--encre-3); }
</style>
