<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import { refreshAll } from '$app/navigation';
  import { api } from '#lib/client/api.ts';
  import { onMount } from 'svelte';
  import { connecter, direct, surGrimoire } from '#lib/client/direct.svelte.ts';
  import { calqueOuvert, fermerCalque, glisserPourFermer, ouvrirCalque } from '#lib/client/gestes.ts';
  import Palette from '#lib/components/Palette.svelte';
  import Toasts from '#lib/components/Toasts.svelte';
  import Icone from '#lib/components/Icone.svelte';

  let { data, children } = $props();
  let theme = $state<'auto' | 'light' | 'dark'>('auto');
  // Menu de gauche réduit à une colonne d'icônes (mémorisé dans ce navigateur)
  let reduit = $state(false);
  function basculerReduit() {
    reduit = !reduit;
    try {
      localStorage.setItem('atelier-menu-reduit', reduit ? '1' : '');
    } catch {
      /* stockage indisponible */
    }
  }
  const palette = $derived(calqueOuvert('palette'));
  const plus = $derived(calqueOuvert('plus'));
  let feuillePlus = $state<HTMLElement>();

  const nav = [
    { href: '/', libelle: 'Tableau', icone: 'tableau' },
    { href: '/salle', libelle: "Salle d'étude", court: 'Salle', icone: 'salle' },
    { href: '/grimoire', libelle: 'Grimoire', icone: 'grimoire' },
    { href: '/simulations', libelle: 'Simulations', court: 'Simul.', icone: 'simulation' },
    { href: '/depot', libelle: 'Dépôt', icone: 'depot' },
    { href: '/memoire', libelle: 'Mémoire', icone: 'memoire' },
    { href: '/skills', libelle: 'Skills', icone: 'skill' }
  ];
  const actif = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));
  // « Plus » est actif quand on est sur une page qui n'a pas son onglet en bas.
  const plusActif = $derived(nav.slice(5).some((l) => actif(l.href)));
  const themes = ['auto', 'dark', 'light'] as const;
  const libelleTheme = { auto: 'Automatique', light: 'Parchemin', dark: 'Chandelle' };

  function appliquerTheme(t: typeof theme) {
    theme = t;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    // La barre d'état du téléphone suit le thème choisi.
    const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    metas.forEach((m) => {
      m.dataset.origine ??= m.content;
      m.content = t === 'auto' ? m.dataset.origine : t === 'dark' ? '#12100c' : '#ede1c6';
    });
    try {
      localStorage.setItem('atelier-theme', t);
    } catch {
      /* stockage indisponible */
    }
  }

  // Pastille rouge du grimoire : « nouvelles » (s'éteint quand on a vu les notions à forger), « toutes », « aucune ».
  const modesPastille = [
    { v: 'nouvelles', l: 'Nouvelles' },
    { v: 'toutes', l: 'Toutes' },
    { v: 'aucune', l: 'Aucune' }
  ] as const;
  async function changerPastille(v: string) {
    await api('/api/reglages', { method: 'POST', json: { pastilleForge: v } }).catch(() => {});
    refreshAll();
  }

  function basculerPalette() {
    if (palette) fermerCalque('palette');
    else ouvrirCalque('palette');
  }

  onMount(() => {
    try {
      const t = localStorage.getItem('atelier-theme') as typeof theme | null;
      if (t) appliquerTheme(t);
      reduit = !!localStorage.getItem('atelier-menu-reduit');
    } catch {
      /* stockage indisponible */
    }
    connecter();
    const fin = surGrimoire(() => refreshAll(), 600);
    const clavier = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        basculerPalette();
      } else if (e.key === 'Escape' && plus) fermerCalque('plus');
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

    // Clavier virtuel : la hauteur réellement visible sert aux pages « plein écran » (Salle, graphe),
    // et la barre d'onglets s'efface pendant la saisie pour laisser la place au texte.
    const racine = document.documentElement;
    const tactile = matchMedia('(pointer: coarse)');
    const vv = window.visualViewport;
    // --vv-haut : décalage du viewport visible (iOS fait glisser la page quand le clavier s'ouvre).
    const hauteur = () => {
      racine.style.setProperty('--vh-visible', `${Math.round(vv?.height ?? window.innerHeight)}px`);
      racine.style.setProperty('--vv-haut', `${Math.max(0, Math.round(vv?.offsetTop ?? 0))}px`);
    };
    const editable = (el: EventTarget | null) =>
      el instanceof HTMLElement && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit|file|color)$/.test((el as HTMLInputElement).type)));
    const focusIn = (e: FocusEvent) => {
      if (tactile.matches && editable(e.target)) racine.dataset.saisie = '';
    };
    const focusOut = () =>
      setTimeout(() => {
        if (!editable(document.activeElement)) delete racine.dataset.saisie;
      }, 60);
    hauteur();
    vv?.addEventListener('resize', hauteur);
    vv?.addEventListener('scroll', hauteur);
    window.addEventListener('resize', hauteur);
    document.addEventListener('focusin', focusIn);
    document.addEventListener('focusout', focusOut);

    window.addEventListener('keydown', clavier);
    document.addEventListener('click', copier);
    return () => {
      fin();
      vv?.removeEventListener('resize', hauteur);
      vv?.removeEventListener('scroll', hauteur);
      window.removeEventListener('resize', hauteur);
      document.removeEventListener('focusin', focusIn);
      document.removeEventListener('focusout', focusOut);
      window.removeEventListener('keydown', clavier);
      document.removeEventListener('click', copier);
    };
  });
</script>

<svelte:head><title>L'Atelier de Merlin</title></svelte:head>

<div class="app" class:reduit>
  <aside class="barre">
    <a href="/" class="marque" aria-label="Accueil">
      <img src="/favicon.svg" alt="" width="38" height="38" />
      <span>L'Atelier<small>de Merlin</small></span>
    </a>
    <button class="recherche" onclick={basculerPalette} title="Chercher (Ctrl K)">
      <Icone nom="recherche" /> <span>Chercher…</span> <kbd>Ctrl K</kbd>
    </button>
    <nav aria-label="Navigation principale">
      {#each nav as l}
        <a href={l.href} class:actif={actif(l.href)} aria-current={actif(l.href) ? 'page' : undefined} title={reduit ? l.libelle : undefined}>
          <Icone nom={l.icone} />
          <span>{l.libelle}</span>
          {#if l.href === '/grimoire' && data.pastilleForge > 0}<span class="pastille" title="Nouvelles notions à forger">{data.pastilleForge}</span>{/if}
        </a>
      {/each}
    </nav>
    <div class="pied">
      <button class="bouton discret petit" onclick={basculerReduit} title={reduit ? 'Déplier le menu' : 'Réduire le menu'} aria-label={reduit ? 'Déplier le menu' : 'Réduire le menu'} aria-pressed={reduit}>
        <Icone nom={reduit ? 'deplier' : 'replier'} />
      </button>
      <a href="/?boite=1" class="bouton discret petit" title="Boîte de Merlin">
        <Icone nom="cloche" />
        {#if direct.nonLues > 0}<span class="pastille">{direct.nonLues}</span>{/if}
      </a>
      <button
        class="bouton discret petit"
        title="Thème : {libelleTheme[theme].toLowerCase()}"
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
      <a href={l.href} class:actif={actif(l.href)} aria-current={actif(l.href) ? 'page' : undefined}>
        <span class="ic">
          <Icone nom={l.icone} taille={21} />
          {#if l.href === '/grimoire' && data.pastilleForge > 0}<span class="pastille mini">{data.pastilleForge}</span>{/if}
        </span>
        <span>{l.court ?? l.libelle}</span>
      </a>
    {/each}
    <button class:actif={plusActif || plus} onclick={() => (plus ? fermerCalque('plus') : ouvrirCalque('plus'))} aria-expanded={plus}>
      <span class="ic">
        <Icone nom="menu" taille={21} />
        {#if direct.nonLues > 0}<span class="pastille mini">{direct.nonLues}</span>{/if}
      </span>
      <span>Plus</span>
    </button>
  </nav>
</div>

{#if plus}
  <div class="voile plus-voile" role="presentation" onclick={() => fermerCalque('plus')}></div>
  <div
    class="feuille-plus"
    role="dialog"
    aria-modal="true"
    aria-label="Plus"
    bind:this={feuillePlus}
    use:glisserPourFermer={{ sens: 'bas', fermer: () => fermerCalque('plus'), feuille: () => feuillePlus }}
  >
    <span class="poignee" aria-hidden="true"></span>
    <button class="chercher-m" onclick={() => ouvrirCalque('palette')}><Icone nom="recherche" /> Chercher une notion, une séance, un PDF…</button>
    <div class="liens-plus">
      <a href="/memoire" data-sveltekit-replacestate class:actif={actif('/memoire')}><Icone nom="memoire" taille={22} /><span>Mémoire<small>Ce que Merlin sait de toi</small></span></a>
      <a href="/skills" data-sveltekit-replacestate class:actif={actif('/skills')}><Icone nom="skill" taille={22} /><span>Skills<small>Ses savoir-faire</small></span></a>
      <a href="/?boite=1" data-sveltekit-replacestate>
        <Icone nom="cloche" taille={22} />
        <span>Boîte de Merlin<small>{direct.nonLues ? `${direct.nonLues} message${direct.nonLues > 1 ? 's' : ''} non lu${direct.nonLues > 1 ? 's' : ''}` : 'Messages du matin et du dimanche'}</small></span>
        {#if direct.nonLues > 0}<span class="pastille">{direct.nonLues}</span>{/if}
      </a>
    </div>
    <div class="reglage-m">
      <span>Pastille du grimoire</span>
      <div class="theme-m" role="radiogroup" aria-label="Pastille du grimoire">
        {#each modesPastille as m}
          <button role="radio" aria-checked={data.modePastille === m.v} class:on={data.modePastille === m.v} onclick={() => changerPastille(m.v)}>{m.l}</button>
        {/each}
      </div>
    </div>
    <div class="theme-m" role="radiogroup" aria-label="Thème">
      {#each themes as t}
        <button role="radio" aria-checked={theme === t} class:on={theme === t} onclick={() => appliquerTheme(t)}>
          <Icone nom={t === 'light' ? 'soleil' : t === 'dark' ? 'lune' : 'auto'} taille={16} />
          {libelleTheme[t]}
        </button>
      {/each}
    </div>
    <p class="etat muet petit-texte"><span class="point" class:ok={direct.connecte}></span> {direct.connecte ? 'En direct avec la tour' : 'Reconnexion…'}</p>
  </div>
{/if}

{#if palette}<Palette onfermer={() => fermerCalque('palette')} />{/if}
<Toasts />

<style>
  .app {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: 236px 1fr;
    min-height: 100dvh;
  }
  /* La barre latérale : une étagère de bois sombre, éclairée par la chandelle. */
  .barre {
    position: sticky;
    top: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 1.1rem 0.8rem 0.9rem;
    border-right: 1px solid var(--bord);
    background:
      radial-gradient(ellipse 120% 40% at 50% 0%, color-mix(in srgb, var(--lueur) 90%, transparent), transparent 70%),
      linear-gradient(180deg, color-mix(in srgb, var(--fond-2) 85%, transparent), color-mix(in srgb, var(--fond) 70%, transparent));
    box-shadow: inset -1px 0 0 var(--liseré);
  }
  .marque {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    text-decoration: none;
    color: var(--encre);
    padding: 0.1rem 0.3rem 0.6rem;
  }
  .marque img {
    border-radius: 9px;
    box-shadow: 0 2px 14px color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .marque span {
    font-family: var(--police-titre);
    font-size: 1.35rem;
    line-height: 1;
    display: flex;
    flex-direction: column;
  }
  .marque small {
    font-size: 0.85rem;
    font-style: italic;
    color: var(--encre-3);
    margin-top: 0.15rem;
  }
  .recherche {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.6rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: color-mix(in srgb, var(--surface) 70%, transparent);
    color: var(--encre-3);
    cursor: pointer;
    text-align: left;
    font-style: italic;
  }
  .recherche kbd {
    font-style: normal;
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
  nav[aria-label='Navigation principale'] a {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.5rem 0.7rem;
    border-radius: var(--r-petit);
    color: var(--encre-2);
    text-decoration: none;
    font-weight: 500;
    font-size: 1.02rem;
  }
  nav[aria-label='Navigation principale'] a:hover {
    background: color-mix(in srgb, var(--encre) 6%, transparent);
    color: var(--encre);
  }
  nav[aria-label='Navigation principale'] a.actif {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--encre);
  }
  nav[aria-label='Navigation principale'] a.actif::before {
    content: '';
    position: absolute;
    left: -0.8rem;
    top: 20%;
    bottom: 20%;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
    box-shadow: 0 0 10px var(--accent);
  }
  nav a.actif :global(svg) {
    color: var(--accent);
  }
  .pastille {
    margin-left: auto;
    min-width: 1.35rem;
    padding: 0 0.35rem;
    border-radius: 999px;
    background: var(--sceau);
    color: #fbeede;
    font-family: var(--police-mono);
    font-size: 0.7rem;
    font-weight: 700;
    text-align: center;
    line-height: 1.35rem;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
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
    background: var(--accent);
    box-shadow: 0 0 8px var(--accent);
  }
  main {
    min-width: 0;
  }
  /* Menu réduit : une colonne d'icônes */
  .app.reduit {
    grid-template-columns: 64px 1fr;
  }
  .reduit .barre {
    padding-left: 0.5rem;
    padding-right: 0.5rem;
    align-items: center;
  }
  .reduit .marque {
    padding: 0.1rem 0 0.6rem;
  }
  .reduit .marque span,
  .reduit .recherche span,
  .reduit .recherche kbd,
  .reduit nav[aria-label='Navigation principale'] a > span:not(.pastille) {
    display: none;
  }
  .reduit .recherche {
    justify-content: center;
    width: 2.6rem;
    height: 2.4rem;
    padding: 0;
  }
  .reduit nav[aria-label='Navigation principale'] a {
    justify-content: center;
    padding: 0.55rem;
  }
  .reduit nav[aria-label='Navigation principale'] a.actif::before {
    left: -0.5rem;
  }
  .reduit nav a .pastille {
    position: absolute;
    top: 0;
    right: -0.2rem;
    min-width: 1.05rem;
    line-height: 1.05rem;
    font-size: 0.6rem;
    padding: 0 0.2rem;
  }
  .reduit .pied {
    flex-direction: column;
  }
  .reduit .point {
    margin: 0.3rem 0 0;
  }
  .onglets {
    display: none;
  }
  @media (max-width: 860px) {
    .app,
    .app.reduit {
      grid-template-columns: 1fr;
      padding-top: env(safe-area-inset-top);
      padding-bottom: var(--bas-mobile);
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
      height: calc(var(--onglets-h) + env(safe-area-inset-bottom));
      padding: 0 max(0.25rem, env(safe-area-inset-left)) env(safe-area-inset-bottom) max(0.25rem, env(safe-area-inset-right));
      background: color-mix(in srgb, var(--fond-2) 90%, transparent);
      backdrop-filter: blur(14px) saturate(1.2);
      -webkit-backdrop-filter: blur(14px) saturate(1.2);
      border-top: 1px solid var(--bord);
      box-shadow: 0 -6px 24px rgb(0 0 0 / 0.12);
    }
    /* Pendant la saisie au clavier virtuel, la barre s'efface. */
    :global(:root[data-saisie]) .onglets {
      display: none;
    }
    .onglets a,
    .onglets button {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-width: 0;
      font-size: 0.72rem;
      font-weight: 550;
      letter-spacing: 0.01em;
      color: var(--encre-3);
      text-decoration: none;
      background: none;
      border: none;
      border-radius: 0;
      cursor: pointer;
      padding: 0;
    }
    .onglets span:last-child {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ic {
      position: relative;
      display: grid;
      place-items: center;
      width: 3.2rem;
      height: 1.9rem;
      border-radius: 999px;
      transition: background 0.2s;
    }
    .onglets .actif {
      color: var(--accent-encre);
    }
    .onglets .actif .ic {
      background: color-mix(in srgb, var(--accent) 16%, transparent);
      box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 22%, transparent);
    }
    .pastille.mini {
      position: absolute;
      top: -3px;
      right: 2px;
      min-width: 1.05rem;
      line-height: 1.05rem;
      font-size: 0.62rem;
      padding: 0 0.25rem;
    }
  }
  :global(:root) {
    --bas-mobile: 0px;
  }
  @media (max-width: 860px) {
    :global(:root) {
      --bas-mobile: calc(var(--onglets-h) + env(safe-area-inset-bottom));
    }
    :global(:root[data-saisie]) {
      --bas-mobile: 0px;
    }
  }

  /* Feuille « Plus » (mobile) */
  .plus-voile {
    z-index: 38;
  }
  .feuille-plus {
    position: fixed;
    z-index: 39;
    left: 0;
    right: 0;
    bottom: var(--bas-mobile);
    max-height: calc(100dvh - var(--bas-mobile) - env(safe-area-inset-top) - 2rem);
    overflow-y: auto;
    padding: 0 1rem 1rem;
    background: var(--surface);
    border-top: 1px solid var(--bord-fort);
    border-radius: 18px 18px 0 0;
    box-shadow: var(--ombre-forte);
    animation: monte 0.22s ease-out;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
  .chercher-m {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.75rem 0.9rem;
    border: 1px solid var(--bord-fort);
    border-radius: 12px;
    background: var(--fond-2);
    color: var(--encre-3);
    font-style: italic;
    text-align: left;
    cursor: pointer;
  }
  .liens-plus {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--bord);
    border-radius: 12px;
    overflow: hidden;
  }
  .liens-plus a {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    padding: 0.8rem 0.95rem;
    color: var(--encre);
    text-decoration: none;
    font-size: 1.05rem;
  }
  .liens-plus a + a {
    border-top: 1px solid var(--bord);
  }
  .liens-plus a :global(svg) {
    color: var(--accent);
  }
  .liens-plus a.actif {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .liens-plus span {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
    flex: 1;
  }
  .liens-plus small {
    color: var(--encre-3);
    font-size: 0.85rem;
  }
  .theme-m {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    padding: 3px;
    gap: 3px;
    background: var(--fond-2);
    border-radius: 12px;
    border: 1px solid var(--bord);
  }
  .theme-m button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 2.6rem;
    border: none;
    border-radius: 9px;
    background: none;
    color: var(--encre-2);
    font-size: 0.92rem;
    cursor: pointer;
  }
  .theme-m button.on {
    background: var(--surface);
    color: var(--encre);
    box-shadow: var(--ombre);
  }
  .reglage-m {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    font-size: 0.9rem;
    color: var(--encre-2);
  }
  .etat {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 0.2rem;
    justify-content: center;
  }
  .etat .point {
    margin: 0;
  }
</style>
