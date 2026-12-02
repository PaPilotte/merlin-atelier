<script lang="ts">
  import { fmt, type Curseur } from './outils.ts';
  let { curseurs, valeurs = $bindable() }: { curseurs: Record<string, Curseur>; valeurs: Record<string, number> } = $props();
</script>

{#if Object.keys(curseurs).length}
  <div class="curseurs">
    {#each Object.entries(curseurs) as [nom, c]}
      <label>
        <span class="nom mono">{nom}</span>
        <input type="range" min={c.min} max={c.max} step={c.pas} bind:value={valeurs[nom]} />
        <input class="val mono" type="number" min={c.min} max={c.max} step={c.pas} bind:value={valeurs[nom]} aria-label="Valeur de {nom}" />
      </label>
    {/each}
  </div>
{/if}

<style>
  .curseurs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 0.4rem 1rem;
  }
  label {
    display: grid;
    grid-template-columns: 3rem 1fr 4.8rem;
    gap: 0.5rem;
    align-items: center;
  }
  .nom {
    font-weight: 600;
    text-align: right;
  }
  .val {
    width: 100%;
    padding: 0.15rem 0.3rem;
    border: 1px solid var(--bord);
    border-radius: 5px;
    background: var(--surface);
    font-size: 0.85rem;
  }
</style>
