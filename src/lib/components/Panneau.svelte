<script lang="ts">
  // Panneau à côté du chat : ce que Merlin (ou Pat) y affiche.
  import SimulationVue from './SimulationVue.svelte';
  import Markdown from './Markdown.svelte';
  import Icone from './Icone.svelte';
  import { api, taille } from '#lib/client/api.ts';
  import type { Cible, Depot, Notion, Simulation } from '#lib/shared/types.ts';

  let {
    cibles = $bindable([]),
    actif = $bindable(0),
    titres,
    onfermer,
    plein = false
  }: { cibles: Cible[]; actif: number; titres: Record<string, string>; onfermer: () => void; /** plein écran (téléphone) */ plein?: boolean } = $props();
  const cible = $derived(cibles[actif]);

  type Contenu =
    | { genre: 'simulation'; sim: Simulation }
    | { genre: 'notion'; n: Notion }
    | { genre: 'depot'; d: Depot & { texte: string } }
    | { genre: 'texte'; titre: string; md: string }
    | { genre: 'erreur'; message: string };
  let contenu = $state<Contenu | null>(null);
  let noms = $state<Record<string, string>>({});

  const libelle = (c: Cible) =>
    c.genre === 'markdown'
      ? c.titre || 'Note'
      : c.genre === 'notion'
        ? titres[c.slug] ?? c.slug
        : c.genre === 'depot'
          ? c.titre || 'Pièce'
          : c.genre === 'seance'
            ? c.slug
            : noms[c.slug] ?? c.titre ?? c.slug;
  const icone = (c: Cible) => ({ simulation: 'simulation', notion: 'grimoire', depot: 'fichier', seance: 'histoire', markdown: 'liste' })[c.genre];

  $effect(() => {
    const c = cible;
    contenu = null;
    if (!c) return;
    (async () => {
      try {
        if (c.genre === 'simulation') {
          const sim = await api<Simulation>(`/api/simulations?slug=${encodeURIComponent(c.slug)}`);
          noms[c.slug] = sim.titre;
          contenu = { genre: 'simulation', sim };
        }
        else if (c.genre === 'notion') contenu = { genre: 'notion', n: (await api<{ notion: Notion }>(`/api/notion/${encodeURIComponent(c.slug)}`)).notion };
        else if (c.genre === 'depot') contenu = { genre: 'depot', d: await api(`/api/depot/${encodeURIComponent(c.id)}`) };
        else if (c.genre === 'seance') {
          const r = await api<{ contenu: string }>(`/api/fichier?f=${encodeURIComponent(`seances/${c.slug}.md`)}`);
          contenu = { genre: 'texte', titre: c.slug, md: r.contenu };
        } else contenu = { genre: 'texte', titre: c.titre, md: c.contenu };
      } catch (e) {
        contenu = { genre: 'erreur', message: (e as Error).message };
      }
    })();
  });
  const sansFm = (s: string) => s.replace(/^---\n[\s\S]*?\n---\n?/, '');
  const existants = $derived(new Set(Object.keys(titres)));
</script>

<aside class="panneau" class:plein>
  <div class="onglets-p">
    {#if plein}
      <button class="retour" onclick={onfermer} aria-label="Revenir à la conversation"><span aria-hidden="true">‹</span> Conversation</button>
    {/if}
    {#each cibles as c, i}
      <button class:actif={i === actif} onclick={() => (actif = i)} title={libelle(c)}><Icone nom={icone(c)} taille={14} /><span>{libelle(c)}</span></button>
    {/each}
    <span class="espace"></span>
    {#if !plein}<button class="fermer" onclick={onfermer} aria-label="Fermer le panneau" title="Fermer le panneau"><Icone nom="fermer" taille={16} /></button>{/if}
  </div>
  <div class="contenu" class:sim={contenu?.genre === 'simulation'}>
    {#if !contenu}
      <p class="muet">Chargement…</p>
    {:else if contenu.genre === 'erreur'}
      <p class="muet">{contenu.message}</p>
    {:else if contenu.genre === 'simulation'}
      <div class="ligne"><h2>{contenu.sim.titre}</h2><span class="espace"></span><a class="bouton petit discret" href="/simulations/{contenu.sim.slug}" target="_blank" title="Ouvrir en grand"><Icone nom="agrandir" taille={15} /></a></div>
      <SimulationVue sim={contenu.sim} compacte />
    {:else if contenu.genre === 'notion'}
      {@const n = contenu.n}
      <div class="ligne"><span class="etiquette forge forge-{n.forge}">{n.forge}</span><span class="etiquette">{n.cours}</span><span class="espace"></span><a class="bouton petit discret" href="/grimoire/n/{n.slug}" target="_blank"><Icone nom="agrandir" taille={15} /></a></div>
      <Markdown source={sansFm(n.corps)} {existants} {titres} />
    {:else if contenu.genre === 'depot'}
      {@const d = contenu.d}
      <h2>{d.nom}</h2>
      <p class="muet petit-texte">{d.genre} · {taille(d.taille)}{d.pages ? ` · ${d.pages} pages` : ''}</p>
      {#if d.genre === 'image'}<img src="/api/depot/{d.id}/fichier" alt={d.nom} class="image" />
      {:else if d.genre === 'pdf'}<iframe src="/api/depot/{d.id}/fichier" title={d.nom} class="pdf"></iframe>
      {:else}<pre class="texte">{d.texte}</pre>{/if}
    {:else}
      {#if contenu.titre}<h2>{contenu.titre}</h2>{/if}
      <Markdown source={contenu.md} {existants} {titres} />
    {/if}
  </div>
</aside>

<style>
  .panneau {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: color-mix(in srgb, var(--surface) 92%, transparent);
    border-left: 1px solid var(--bord);
  }
  .onglets-p {
    display: flex;
    gap: 2px;
    padding: 0.4rem;
    border-bottom: 1px solid var(--bord);
    overflow-x: auto;
    flex-shrink: 0;
  }
  .onglets-p button {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    max-width: 180px;
    padding: 0.3rem 0.6rem;
    border: none;
    border-radius: 6px;
    background: none;
    cursor: pointer;
    font-size: 0.82rem;
    color: var(--encre-2);
  }
  .onglets-p button span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .onglets-p {
    scrollbar-width: none;
  }
  .onglets-p button.actif {
    background: var(--accent-doux);
    color: var(--accent-encre);
  }
  .onglets-p .fermer {
    position: sticky;
    right: 0;
    flex-shrink: 0;
    background: var(--surface);
    color: var(--encre-2);
  }
  .retour {
    position: sticky;
    left: 0;
    z-index: 1;
    flex-shrink: 0;
    font-weight: 600;
    color: var(--accent-encre) !important;
    background: var(--surface) !important;
    max-width: none !important;
  }
  .retour span {
    font-size: 1.4rem;
    line-height: 1;
  }
  .plein .onglets-p {
    padding: calc(0.4rem + env(safe-area-inset-top)) 0.4rem 0.4rem;
    background: var(--surface);
  }
  .plein {
    border-left: none;
    background: var(--surface);
  }
  .contenu {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 1rem 1.1rem 2rem;
  }
  /* Simulation : colonne qui remplit le panneau ; le défilement ne vient qu'en dessous de la hauteur minimale. */
  .contenu.sim {
    display: flex;
    flex-direction: column;
    padding-bottom: 0.8rem;
  }
  .contenu.sim :global(.ligne) {
    flex-shrink: 0;
  }
  .contenu.sim h2 {
    font-size: 1.05rem;
    margin-bottom: 0.3rem;
  }
  h2 {
    margin: 0 0 0.5rem;
    font-size: 1.3rem;
  }
  @media (pointer: coarse) {
    .onglets-p button {
      min-height: 2.4rem;
      font-size: 0.9rem;
    }
    .onglets-p .fermer {
      min-width: 2.6rem;
      justify-content: center;
    }
  }
  @media (max-width: 860px) {
    .retour {
    position: sticky;
    left: 0;
    z-index: 1;
    flex-shrink: 0;
    font-weight: 600;
    color: var(--accent-encre) !important;
    background: var(--surface) !important;
    max-width: none !important;
  }
  .retour span {
    font-size: 1.4rem;
    line-height: 1;
  }
  .plein .onglets-p {
    padding: calc(0.4rem + env(safe-area-inset-top)) 0.4rem 0.4rem;
    background: var(--surface);
  }
  .plein {
    border-left: none;
    background: var(--surface);
  }
  .contenu {
      padding: 0.8rem 0.9rem calc(1.5rem + env(safe-area-inset-bottom));
    }
    .pdf {
      height: 65dvh;
    }
  }
  .image {
    max-width: 100%;
    border-radius: var(--r-petit);
  }
  .pdf {
    width: 100%;
    height: 75vh;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
  }
  .texte {
    font-family: var(--police-mono);
    font-size: 0.8rem;
    white-space: pre-wrap;
    background: var(--surface-2);
    padding: 0.8rem;
    border-radius: var(--r-petit);
  }
</style>
