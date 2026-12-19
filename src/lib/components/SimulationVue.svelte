<script lang="ts">
  import { onMount } from 'svelte';
  import { REGISTRE } from '#lib/sims/registre.ts';
  import type { Simulation } from '#lib/shared/types.ts';

  let { sim, compacte = false, remplir = false }: { sim: Simulation; compacte?: boolean; /** occupe toute la hauteur du parent (page plein cadre) */ remplir?: boolean } = $props();
  const Comp = $derived(sim.mode === 'composant' && sim.composant ? REGISTRE[sim.composant] : null);
  // Les paramètres changent quand Merlin met à jour la simulation : on remonte le composant.
  const cle = $derived(JSON.stringify([sim.slug, sim.composant, sim.params, sim.cree]));
  // Les simulations sont interactives (hasard, animation, canvas) : rendu dans le navigateur uniquement.
  let monte = $state(false);
  let ouverte = $state(false);
  onMount(() => (monte = true));
</script>

<div class="vue-sim" class:compacte class:remplir>
  {#if sim.description && !remplir}<button type="button" class="description" class:ouverte onclick={() => (ouverte = !ouverte)} title="Cliquer pour tout lire">{sim.description}</button>{/if}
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
  .vue-sim {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .description {
    margin: 0 0 0.5rem;
    color: var(--encre-2);
    font: inherit;
    text-align: left;
    width: 100%;
    background: none;
    border: none;
    padding: 0;
    cursor: default;
  }
  iframe {
    width: 100%;
    height: min(78vh, 720px);
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: #1a1a22;
  }
  /* Dans le panneau : la simulation prend toute la hauteur libre (elle suit le curseur de largeur et la fenêtre). */
  .compacte {
    flex: 1;
  }
  .compacte .description {
    font-size: 0.85rem;
    line-height: 1.35;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    cursor: pointer;
  }
  .compacte .description.ouverte {
    display: block;
  }
  .remplir {
    flex: 1;
    min-height: 0;
  }
  .remplir iframe {
    flex: 1;
    height: auto;
    min-height: 0;
    border: none;
    border-radius: 0;
  }
  .compacte iframe {
    flex: 1;
    height: auto;
    min-height: 360px;
  }
</style>
