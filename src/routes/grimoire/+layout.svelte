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

<div class="grimoire" class:plein>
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
  @media (max-width: 860px) {
    .grimoire.plein {
      height: calc(100dvh - 60px - env(safe-area-inset-bottom));
    }
  }
</style>
