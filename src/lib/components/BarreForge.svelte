<script lang="ts">
  let { parEtat, total, legende = false }: { parEtat: Record<string, number>; total: number; legende?: boolean } = $props();
  const etats = [
    { cle: 'neuve', classe: 'forge-neuve' },
    { cle: 'fragile', classe: 'forge-fragile' },
    { cle: 'solide', classe: 'forge-solide' },
    { cle: 'maîtrisée', classe: 'forge-maîtrisée' }
  ];
</script>

<div class="barre" role="img" aria-label={etats.map((e) => `${parEtat[e.cle] ?? 0} ${e.cle}`).join(', ')}>
  {#each etats as e}
    {#if parEtat[e.cle]}<span class={e.classe} style="flex:{parEtat[e.cle]}" title="{parEtat[e.cle]} {e.cle}"></span>{/if}
  {/each}
  {#if !total}<span class="vide"></span>{/if}
</div>
{#if legende}
  <div class="legende">
    {#each etats as e}
      <span class="etiquette forge {e.classe}">{parEtat[e.cle] ?? 0} {e.cle}</span>
    {/each}
  </div>
{/if}

<style>
  .barre {
    display: flex;
    gap: 2px;
    height: 10px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--fond-2);
  }
  .barre span {
    background: var(--c);
  }
  .barre .vide {
    flex: 1;
    background: var(--fond-2);
  }
  .legende {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.6rem;
  }
</style>
