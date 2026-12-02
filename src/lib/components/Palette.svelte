<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api } from '#lib/client/api.ts';

  let { onfermer }: { onfermer: () => void } = $props();

  type Resultat = { genre: string; ref: string; titre: string; extrait?: string; action?: () => void };
  let q = $state('');
  let resultats = $state<Resultat[]>([]);
  let sel = $state(0);
  let champ: HTMLInputElement;
  let notions: { slug: string; titre: string; cours: string; forge: string }[] = [];

  const commandes: Resultat[] = [
    { genre: 'action', ref: '/salle?nouvelle=1', titre: 'Nouvelle séance avec Merlin' },
    { genre: 'action', ref: '/salle?nouvelle=1&dire=Forge.', titre: 'Forger les notions dues' },
    { genre: 'action', ref: "/salle?nouvelle=1&dire=Où j'en suis ?", titre: "« Où j'en suis ? »" },
    { genre: 'action', ref: '/grimoire', titre: 'Graphe du grimoire' },
    { genre: 'action', ref: '/grimoire/notions', titre: 'Toutes les notions' },
    { genre: 'action', ref: '/grimoire/seances', titre: 'Journal des séances' },
    { genre: 'action', ref: '/depot', titre: 'Déposer un fichier' },
    { genre: 'action', ref: '/simulations', titre: 'Simulations' },
    { genre: 'action', ref: '/memoire?f=ajustements.md', titre: 'Ajustements de Merlin' },
    { genre: 'action', ref: '/memoire?f=apprenti.md', titre: "Fiche de l'apprenti" }
  ];

  const lien = (r: Resultat) =>
    r.genre === 'notion' ? `/grimoire/n/${r.ref}` : r.genre === 'seance' ? `/grimoire/s/${r.ref}` : r.genre === 'depot' ? `/depot?id=${r.ref}` : r.genre === 'fichier' ? `/memoire?f=${r.ref}` : r.ref;

  const normaliser = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  let minuteur: ReturnType<typeof setTimeout>;
  $effect(() => {
    const terme = q.trim();
    clearTimeout(minuteur);
    if (!terme) {
      resultats = commandes;
      sel = 0;
      return;
    }
    const n = normaliser(terme);
    const rapides: Resultat[] = [
      ...commandes.filter((c) => normaliser(c.titre).includes(n)),
      ...notions.filter((x) => normaliser(x.titre + ' ' + x.slug + ' ' + x.cours).includes(n)).slice(0, 6).map((x) => ({ genre: 'notion', ref: x.slug, titre: x.titre }))
    ];
    resultats = rapides;
    sel = 0;
    minuteur = setTimeout(async () => {
      const r = await api<Resultat[]>(`/api/recherche?q=${encodeURIComponent(terme)}`).catch(() => []);
      const vus = new Set(rapides.map((x) => x.genre + x.ref));
      resultats = [...rapides, ...r.filter((x) => !vus.has(x.genre + x.ref))];
    }, 160);
  });

  function ouvrir(r: Resultat) {
    // La palette occupe une entrée d'historique : on la remplace par la page choisie,
    // pour qu'un « retour » ramène là où on était, sans rouvrir la palette.
    goto(lien(r), { replace: page.state.calque === 'palette' });
  }

  function clavier(e: KeyboardEvent) {
    if (e.key === 'Escape') onfermer();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      sel = Math.min(sel + 1, resultats.length - 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      sel = Math.max(sel - 1, 0);
    } else if (e.key === 'Enter' && resultats[sel]) {
      e.preventDefault();
      ouvrir(resultats[sel]);
    }
  }

  const libelles: Record<string, string> = { notion: 'Notion', seance: 'Séance', fichier: 'Fichier', depot: 'Dépôt', action: 'Aller' };

  onMount(() => {
    champ.focus();
    api<typeof notions>('/api/grimoire').then((n) => (notions = n)).catch(() => {});
  });
</script>

<div class="voile" role="presentation" onclick={onfermer}></div>
<div class="palette carte" role="dialog" aria-modal="true" aria-label="Recherche">
  <div class="tete">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" /></svg>
    <input bind:this={champ} bind:value={q} onkeydown={clavier} class="entree" placeholder="Notion, séance, PDF de cours, action…" aria-label="Rechercher" enterkeyhint="go" autocomplete="off" />
    <button class="fermer" onclick={onfermer}>Fermer</button>
  </div>
  <ul role="listbox">
    {#each resultats as r, i (r.genre + r.ref)}
      <li role="option" aria-selected={i === sel}>
        <button class:sel={i === sel} onmouseenter={() => (sel = i)} onclick={() => ouvrir(r)}>
          <span class="genre">{libelles[r.genre] ?? r.genre}</span>
          <span class="titre">
            {r.titre}
            {#if r.extrait}<small>{r.extrait}</small>{/if}
          </span>
        </button>
      </li>
    {:else}
      <li class="vide">Rien trouvé. Le grimoire ne contient peut-être pas encore cette notion.</li>
    {/each}
  </ul>
  <div class="aide muet petit-texte"><kbd>↑</kbd><kbd>↓</kbd> naviguer · <kbd>Entrée</kbd> ouvrir · <kbd>Échap</kbd> fermer</div>
</div>

<style>
  .voile {
    position: fixed;
    inset: 0;
    background: var(--voile);
    z-index: 90;
    backdrop-filter: blur(3px);
    -webkit-backdrop-filter: blur(3px);
  }
  .palette {
    position: fixed;
    z-index: 91;
    top: 12vh;
    left: 50%;
    transform: translateX(-50%);
    width: min(640px, calc(100vw - 2rem));
    max-height: 70dvh;
    display: flex;
    flex-direction: column;
    box-shadow: var(--ombre-forte);
    overflow: hidden;
    background: var(--surface);
    animation: apparait 0.15s ease-out;
  }
  .tete {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0 0.5rem 0 1.1rem;
    border-bottom: 1px solid var(--bord);
    color: var(--encre-3);
  }
  .entree {
    flex: 1;
    min-width: 0;
    border: none;
    padding: 1rem 0;
    font-size: 1.1rem;
    background: transparent;
    outline: none;
  }
  .entree::placeholder {
    font-style: italic;
    color: var(--encre-3);
  }
  .fermer {
    display: none;
    width: auto;
    border: none;
    background: none;
    color: var(--accent-encre);
    padding: 0.5rem;
    cursor: pointer;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0.35rem;
    overflow-y: auto;
  }
  button {
    width: 100%;
    display: flex;
    gap: 0.75rem;
    align-items: baseline;
    text-align: left;
    padding: 0.55rem 0.7rem;
    border: none;
    background: none;
    border-radius: var(--r-petit);
    cursor: pointer;
  }
  button.sel {
    background: var(--accent-doux);
  }
  li.vide {
    padding: 1.2rem;
    font-style: italic;
    color: var(--encre-3);
  }
  .genre {
    flex: 0 0 4.2rem;
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--encre-3);
  }
  .titre {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  small {
    color: var(--encre-3);
    font-size: 0.8rem;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .aide {
    border-top: 1px solid var(--bord);
    padding: 0.45rem 0.9rem;
    display: flex;
    gap: 0.3rem;
    align-items: center;
  }
  /* Sur téléphone : la palette occupe le haut de l'écran, au-dessus du clavier. */
  @media (max-width: 860px), (pointer: coarse) {
    .palette {
      top: calc(env(safe-area-inset-top) + 0.5rem);
      width: calc(100vw - 1rem);
      max-height: calc(var(--vh-visible, 100dvh) - env(safe-area-inset-top) - 1rem);
      border-radius: 14px;
    }
    .fermer {
      display: block;
    }
    .aide {
      display: none;
    }
    ul button {
      padding: 0.75rem 0.7rem;
    }
  }
</style>
