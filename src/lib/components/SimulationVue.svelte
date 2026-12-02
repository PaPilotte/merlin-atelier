<script lang="ts">
  import { onMount } from 'svelte';
  import { REGISTRE } from '#lib/sims/registre.ts';
  import type { Simulation } from '#lib/shared/types.ts';

  let { sim, compacte = false }: { sim: Simulation; compacte?: boolean } = $props();
  const Comp = $derived(sim.mode === 'composant' && sim.composant ? REGISTRE[sim.composant] : null);
  // Les paramètres changent quand Merlin met à jour la simulation : on remonte le composant.
  const cle = $derived(JSON.stringify([sim.slug, sim.composant, sim.params, sim.cree]));
  // Les simulations sont interactives (hasard, animation, canvas) : rendu dans le navigateur uniquement.
  let monte = $state(false);
  onMount(() => (monte = true));
</script>

<div class="vue-sim" class:compacte>
  {#if sim.description}<p class="description">{sim.description}</p>{/if}
  {#if sim.mode === 'html'}
    <iframe
      src="/bac-a-sable/{sim.slug}?v={encodeURIComponent(sim.cree)}"
      title={sim.titre}
      sandbox="allow-scripts"
      loading="lazy"
      referrerpolicy="no-referrer"
    ></iframe>
  {:else if !monte}
    <p class="muet">Préparation de la simulation…</p>
  {:else if Comp}
    {#key cle}<Comp params={sim.params ?? {}} />{/key}
  {:else}
    <p class="vide">Composant inconnu : « {sim.composant} ».</p>
  {/if}
</div>

<style>
  .description {
    margin: 0 0 0.8rem;
    color: var(--encre-2);
  }
  iframe {
    width: 100%;
    height: min(78vh, 720px);
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: #fff;
  }
  .compacte iframe {
    height: 60vh;
  }
</style>
