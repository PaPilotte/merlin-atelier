<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import { invalidateAll } from '$app/navigation';
  import { onMount } from 'svelte';
  import { connecter, direct, surGrimoire } from '#lib/client/direct.svelte.ts';
  import Palette from '#lib/components/Palette.svelte';
  import Toasts from '#lib/components/Toasts.svelte';
  import Icone from '#lib/components/Icone.svelte';

  let { data, children } = $props();
  let palette = $state(false);
  let theme = $state<'auto' | 'light' | 'dark'>('auto');

  const nav = [
    { href: '/', libelle: 'Tableau', icone: 'tableau' },
    { href: '/salle', libelle: "Salle d'étude", icone: 'salle' },
    { href: '/grimoire', libelle: 'Grimoire', icone: 'grimoire' },
    { href: '/simulations', libelle: 'Simulations', icone: 'simulation' },
    { href: '/depot', libelle: 'Dépôt', icone: 'depot' },
    { href: '/memoire', libelle: 'Mémoire', icone: 'memoire' },
    { href: '/skills', libelle: 'Skills', icone: 'skill' }
  ];
  const actif = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));

  function appliquerTheme(t: typeof theme) {
    theme = t;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem('atelier-theme', t);
    } catch {
      /* stockage indisponible */
    }
  }

  onMount(() => {
    try {
      const t = localStorage.getItem('atelier-theme') as typeof theme | null;
      if (t) appliquerTheme(t);
    } catch {
      /* stockage indisponible */
    }
    connecter();
    const fin = surGrimoire(() => invalidateAll(), 600);
    const clavier = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        palette = !palette;
      }
    };
    // Boutons « copier » des blocs de code rendus en Markdown
    const copier = (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('[data-copier]');
      if (!b) return;
      const code = b.parentElement?.querySelector('code')?.textContent ?? '';
      navigator.clipboard?.writeText(code);
      b.textContent = '✓';
      setTimeout(() => (b.textContent = '⧉'), 1200);
    };
    window.addEventListener('keydown', clavier);
    document.addEventListener('click', copier);
    return () => {
      fin();
      window.removeEventListener('keydown', clavier);
      document.removeEventListener('click', copier);
    };
  });
</script>

<svelte:head><title>L'Atelier de Merlin</title></svelte:head>

<div class="app">
  <aside class="barre">
    <a href="/" class="marque" aria-label="Accueil">
      <img src="/favicon.svg" alt="" width="30" height="30" />
      <span>L'Atelier<small>de Merlin</small></span>
    </a>
    <button class="recherche" onclick={() => (palette = true)}>
      <Icone nom="recherche" /> <span>Chercher…</span> <kbd>Ctrl K</kbd>
    </button>
    <nav aria-label="Navigation principale">
      {#each nav as l}
        <a href={l.href} class:actif={actif(l.href)} aria-current={actif(l.href) ? 'page' : undefined}>
          <Icone nom={l.icone} />
          <span>{l.libelle}</span>
          {#if l.href === '/grimoire' && data.dues > 0}<span class="pastille" title="Notions à forger">{data.dues}</span>{/if}
        </a>
      {/each}
    </nav>
    <div class="pied">
      <a href="/?boite=1" class="bouton discret petit" title="Boîte de Merlin">
        <Icone nom="cloche" />
        {#if direct.nonLues > 0}<span class="pastille">{direct.nonLues}</span>{/if}
      </a>
      <button
        class="bouton discret petit"
        title="Thème : {theme === 'auto' ? 'automatique' : theme === 'light' ? 'clair' : 'sombre'}"
        onclick={() => appliquerTheme(theme === 'auto' ? 'dark' : theme === 'dark' ? 'light' : 'auto')}
      >
        <Icone nom={theme === 'light' ? 'soleil' : theme === 'dark' ? 'lune' : 'auto'} />
      </button>
      <span class="point" class:ok={direct.connecte} title={direct.connecte ? 'En direct' : 'Reconnexion…'}></span>
    </div>
  </aside>

  <main>
    {@render children()}
  </main>

  <nav class="onglets" aria-label="Navigation mobile">
    {#each nav.slice(0, 5) as l}
      <a href={l.href} class:actif={actif(l.href)}>
        <Icone nom={l.icone} />
        <span>{l.libelle.replace("Salle d'étude", 'Salle')}</span>
      </a>
    {/each}
    <button onclick={() => (palette = true)}><Icone nom="recherche" /><span>Chercher</span></button>
  </nav>
</div>

{#if palette}<Palette onfermer={() => (palette = false)} />{/if}
<Toasts />

<style>
  .app {
    display: grid;
    grid-template-columns: 232px 1fr;
    min-height: 100dvh;
  }
  .barre {
    position: sticky;
    top: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 1rem 0.75rem;
    border-right: 1px solid var(--bord);
    background: var(--fond-2);
  }
  .marque {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    text-decoration: none;
    color: var(--encre);
    padding: 0.2rem 0.4rem 0.5rem;
  }
  .marque span {
    font-family: var(--police-titre);
    font-size: 1.15rem;
    font-weight: 650;
    line-height: 1.05;
    display: flex;
    flex-direction: column;
  }
  .marque small {
    font-size: 0.78rem;
    color: var(--encre-3);
    font-weight: 500;
  }
  .recherche {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: var(--surface);
    color: var(--encre-3);
    cursor: pointer;
    text-align: left;
  }
  .recherche span {
    flex: 1;
  }
  nav[aria-label='Navigation principale'] {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: 0.4rem;
  }
  nav a {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.5rem 0.65rem;
    border-radius: var(--r-petit);
    color: var(--encre-2);
    text-decoration: none;
    font-weight: 500;
  }
  nav a:hover {
    background: var(--surface);
    color: var(--encre);
  }
  nav a.actif {
    background: var(--surface);
    color: var(--encre);
    box-shadow: var(--ombre);
  }
  nav a.actif :global(svg) {
    color: var(--accent);
  }
  .pastille {
    margin-left: auto;
    min-width: 1.35rem;
    padding: 0 0.35rem;
    border-radius: 999px;
    background: var(--f-fragile);
    color: #fff;
    font-size: 0.72rem;
    font-weight: 700;
    text-align: center;
    line-height: 1.35rem;
  }
  .pied {
    margin-top: auto;
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .pied .pastille {
    margin-left: 0.2rem;
  }
  .point {
    margin-left: auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--f-fantome);
  }
  .point.ok {
    background: var(--ok);
  }
  main {
    min-width: 0;
  }
  .onglets {
    display: none;
  }
  @media (max-width: 860px) {
    .app {
      grid-template-columns: 1fr;
      padding-bottom: calc(60px + env(safe-area-inset-bottom));
    }
    .barre {
      display: none;
    }
    .onglets {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      position: fixed;
      inset: auto 0 0 0;
      z-index: 40;
      background: color-mix(in srgb, var(--fond-2) 92%, transparent);
      backdrop-filter: blur(12px);
      border-top: 1px solid var(--bord);
      padding-bottom: env(safe-area-inset-bottom);
    }
    .onglets a,
    .onglets button {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 0.45rem 0 0.4rem;
      font-size: 0.68rem;
      color: var(--encre-3);
      text-decoration: none;
      background: none;
      border: none;
      border-radius: 0;
    }
    .onglets a.actif {
      color: var(--accent);
      background: none;
      box-shadow: none;
    }
  }
</style>
