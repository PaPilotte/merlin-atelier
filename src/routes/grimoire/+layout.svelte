<script lang="ts">
  import { page } from '$app/state';
  import { refreshAll } from '$app/navigation';
  import { onMount } from 'svelte';
  import { api } from '#lib/client/api.ts';
  import Icone from '#lib/components/Icone.svelte';
  let { children } = $props();
  const onglets = [
    { href: '/grimoire', libelle: 'Graphe', icone: 'graphe' },
    { href: '/grimoire/notions', libelle: 'Notions', icone: 'liste' },
    { href: '/grimoire/seances', libelle: 'Séances', icone: 'histoire' },
    { href: '/grimoire/carte', libelle: 'Carte', icone: 'grimoire' },
    { href: '/grimoire/brouillons', libelle: 'Brouillons', icone: 'crayon' }
  ];
  const actif = (h: string) => (h === '/grimoire' ? page.url.pathname === '/grimoire' : page.url.pathname.startsWith(h));
  const plein = $derived(page.url.pathname === '/grimoire');
  // Ouvrir le grimoire, c'est avoir vu les notions à forger : la pastille rouge s'éteint
  // (jusqu'à ce qu'une nouvelle notion arrive à échéance).
  onMount(() => {
    if (page.data.pastilleForge > 0)
      api('/api/reglages', { method: 'POST', json: { duesVues: true } })
        .then(() => refreshAll())
        .catch(() => {});
  });
</script>

<div class="grimoire" class:plein>
  <nav class="onglets-g" aria-label="Sections du grimoire">
    {#each onglets as o}
      <a href={o.href} class:actif={actif(o.href)}>
        <Icone nom={o.icone} taille={16} /> {o.libelle}
        {#if o.href === '/grimoire/brouillons' && page.data.brouillonsAttente > 0}<span class="pastille">{page.data.brouillonsAttente}</span>{/if}
      </a>
    {/each}
  </nav>
  {@render children()}
</div>

<style>
  .grimoire {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
  }
  .grimoire.plein {
    height: 100dvh;
  }
  .onglets-g {
    display: flex;
    gap: 0.25rem;
    padding: 0.7rem 1.2rem 0;
    background: color-mix(in srgb, var(--fond) 60%, transparent);
    border-bottom: 1px solid var(--bord);
    overflow-x: auto;
    flex-shrink: 0;
  }
  .onglets-g a {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.5rem 0.8rem;
    color: var(--encre-2);
    text-decoration: none;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    white-space: nowrap;
    font-weight: 500;
  }
  .onglets-g a.actif {
    color: var(--encre);
    border-bottom-color: var(--accent);
  }
  .onglets-g a.actif :global(svg) {
    color: var(--accent);
  }
  .pastille {
    display: inline-grid;
    place-items: center;
    min-width: 1.1rem;
    height: 1.1rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--f-fragile);
    color: white;
    font-size: 0.68rem;
    font-weight: 700;
    margin-left: 0.15rem;
  }
  @media (max-width: 860px) {
    .grimoire {
      min-height: auto;
    }
    .grimoire.plein {
      height: calc(100dvh - var(--bas-mobile));
    }
    /* Quatre onglets égaux qui tiennent dans la largeur */
    .onglets-g {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0;
      padding: 0.2rem 0.4rem 0;
      scrollbar-width: none;
    }
    .onglets-g a {
      flex-direction: column;
      gap: 0.1rem;
      padding: 0.45rem 0.2rem 0.4rem;
      font-size: 0.85rem;
      justify-content: center;
    }
  }
</style>
