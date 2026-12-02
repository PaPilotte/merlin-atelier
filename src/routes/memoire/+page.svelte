<script lang="ts">
  import { page } from '$app/state';
  import FichierEditable from '#lib/components/FichierEditable.svelte';
  import Icone from '#lib/components/Icone.svelte';

  let { data } = $props();
  const f = $derived(page.url.searchParams.get('f'));
  const p = $derived(page.url.searchParams.get('p'));
  const selection = $derived(p ? { source: 'profil' as const, f: p } : { source: 'grimoire' as const, f: f ?? data.grimoire[0] ?? 'apprenti.md' });
  const infoProfil = $derived(data.profil.find((x) => x.rel === p));
  const existants = $derived(new Set(Object.keys(data.titres)));

  const descriptions: Record<string, string> = {
    'apprenti.md': 'Qui tu es : cursus, passions, priorités. Merlin la lit au début des leçons et la met à jour quand un fait durable change.',
    'ajustements.md': "Ce que Merlin a appris sur ta façon d'apprendre (≤ 40 lignes). Une règle par puce, datée, avec sa raison. Tu peux tout corriger.",
    'SOUL.md': "La voix de Merlin. Il n'y touche jamais seul : il propose, tu décides.",
    'MEMORY.md': 'Notes personnelles de Merlin (environnement, conventions). Injectées dans chaque nouvelle session.',
    'USER.md': 'Ce que Hermes retient de toi en 3 à 5 traits. Injecté dans chaque nouvelle session.'
  };
  const nom = $derived(selection.f.split('/').at(-1)!);
</script>

<div class="page">
  <aside class="liste">
    <h3>Grimoire</h3>
    {#each data.grimoire as g}
      <a href="/memoire?f={g}" class:actif={!p && selection.f === g}><Icone nom="grimoire" taille={15} /> {g}</a>
    {/each}
    <h3>Profil Hermes</h3>
    {#each data.profil as x}
      <a href="/memoire?p={encodeURIComponent(x.rel)}" class:actif={p === x.rel}>
        <Icone nom={x.genre === 'ame' ? 'eclair' : 'memoire'} taille={15} />
        <span>{x.nom}</span>
        {#if x.limite}<span class="jauge" class:plein={x.taille / x.limite > 0.9} title="{x.taille} / {x.limite} caractères"><i style="width:{Math.min(100, (x.taille / x.limite) * 100)}%"></i></span>{/if}
      </a>
    {:else}
      <p class="muet petit-texte">Profil introuvable. Vérifie HERMES_HOME.</p>
    {/each}
  </aside>

  <article class="carte">
    <h1>{nom}</h1>
    {#if descriptions[nom]}<p class="muet">{descriptions[nom]}</p>{/if}
    {#if infoProfil?.limite}
      <div class="usage">
        <div class="barre" class:plein={infoProfil.taille / infoProfil.limite > 0.9}><i style="width:{Math.min(100, (infoProfil.taille / infoProfil.limite) * 100)}%"></i></div>
        <span class="petit-texte mono">{infoProfil.taille} / {infoProfil.limite} caractères</span>
      </div>
    {/if}
    {#key selection.source + selection.f}
      <FichierEditable
        f={selection.f}
        source={selection.source}
        {existants}
        titres={data.titres}
        avertissement={selection.source === 'profil'
          ? "Hermes injecte ce fichier au DÉBUT de chaque session : la séance en cours ne verra pas ta modification, la prochaine oui. Une copie de l'ancienne version est gardée dans les données de l'Atelier."
          : ''}
      />
    {/key}
  </article>
</div>

<style>
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
    display: grid;
    grid-template-columns: 230px minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }
  .liste {
    display: flex;
    flex-direction: column;
    gap: 2px;
    position: sticky;
    top: 1rem;
  }
  .liste h3 {
    font-family: var(--police);
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
    margin: 0.8rem 0.5rem 0.3rem;
  }
  .liste a {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.45rem 0.6rem;
    border-radius: 6px;
    text-decoration: none;
    color: var(--encre-2);
    font-size: 0.9rem;
  }
  .liste a span:first-of-type {
    flex: 1;
  }
  .liste a.actif {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--encre);
  }
  .liste a.actif :global(svg) {
    color: var(--accent);
  }
  .jauge,
  .barre {
    width: 44px;
    height: 5px;
    background: var(--fond-2);
    border-radius: 3px;
    overflow: hidden;
    flex: none;
  }
  .barre {
    width: 200px;
    height: 7px;
  }
  .jauge i,
  .barre i {
    display: block;
    height: 100%;
    background: var(--f-solide);
  }
  .plein i {
    background: var(--f-fragile);
  }
  .usage {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 1rem;
  }
  article {
    padding: 1.2rem 1.4rem;
  }
  h1 {
    font-size: 1.4rem;
  }
  @media (max-width: 860px) {
    .page {
      grid-template-columns: 1fr;
      padding: 1rem;
    }
    .page {
      padding: 0.8rem 0.75rem 2rem;
      gap: 0.6rem;
    }
    /* Les fichiers deviennent une rangée d'onglets qui défile */
    .liste {
      position: static;
      flex-direction: row;
      overflow-x: auto;
      scrollbar-width: none;
      margin: 0 -0.75rem;
      padding: 0.1rem 0.75rem 0.3rem;
      gap: 0.3rem;
    }
    .liste::-webkit-scrollbar {
      display: none;
    }
    .liste h3 {
      display: none;
    }
    .liste a {
      flex-shrink: 0;
      white-space: nowrap;
      border: 1px solid var(--bord);
      background: var(--surface);
      border-radius: 999px;
      padding: 0.45rem 0.8rem;
    }
    .liste a.actif {
      border-color: var(--accent);
      background: var(--accent-doux);
      box-shadow: none;
    }
    article {
      padding: 1rem;
    }
    .barre {
      width: auto;
      flex: 1;
    }
  }
</style>
