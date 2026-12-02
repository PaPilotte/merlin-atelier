<script lang="ts">
  import { page } from '$app/state';
  import Icone from '#lib/components/Icone.svelte';
  let { children } = $props();
  const onglets = [
    { href: '/grimoire', libelle: 'Graphe', icone: 'graphe' },
    { href: '/grimoire/notions', libelle: 'Notions', icone: 'liste' },
    { href: '/grimoire/seances', libelle: 'Séances', icone: 'histoire' },
    { href: '/grimoire/carte', libelle: 'Carte', icone: 'grimoire' }
  ];
  const actif = (h: string) => (h === '/grimoire' ? page.url.pathname === '/grimoire' : page.url.pathname.startsWith(h));
  const plein = $derived(page.url.pathname === '/grimoire');
</script>

<div class="grimoire" class:plein class:plein-ecran={plein}>
  <nav class="onglets-g" aria-label="Sections du grimoire">
    {#each onglets as o}
      <a href={o.href} class:actif={actif(o.href)}><Icone nom={o.icone} taille={16} /> {o.libelle}</a>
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
  @media (max-width: 860px) {
    .grimoire {
      min-height: auto;
    }
    .grimoire.plein {
      height: calc(var(--vh-visible, 100dvh) - var(--bas-mobile) - env(safe-area-inset-top));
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
