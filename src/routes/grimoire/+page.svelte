<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import Graphe from '#lib/components/Graphe.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import Markdown from '#lib/components/Markdown.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import type { Notion } from '#lib/shared/types.ts';
  import { glisserPourFermer } from '#lib/client/gestes.ts';

  let { data } = $props();
  let graphe = $state<Graphe>();
  let selection = $state<string | null>(page.url.searchParams.get('n'));
  let coursActifs = $state<Set<string>>(new Set());
  let etatsActifs = $state<Set<string>>(new Set());
  let duesSeules = $state(false);
  let fantomes = $state(true);
  let hierarchique = $state(true);
  let recherche = $state('');
  let feuille = $state<HTMLElement>();
  let legende = $state(false); // sur téléphone, la légende se replie derrière un « ? »

  const etats = ['neuve', 'fragile', 'solide', 'maîtrisée'];
  const basculer = (s: Set<string>, v: string) => {
    const n = new Set(s);
    if (n.has(v)) n.delete(v);
    else n.add(v);
    return n;
  };

  const filtre = $derived.by(() => {
    const c = coursActifs;
    const e = etatsActifs;
    const d = duesSeules;
    const f = fantomes;
    return (n: { genre: string; cours: string; forge: string; due: boolean }) => {
      if (n.genre === 'fantome') return f && !d && !e.size;
      if (c.size && !c.has(n.cours || 'Sans cours')) return false;
      if (e.size && !e.has(n.forge)) return false;
      if (d && !n.due) return false;
      return true;
    };
  });

  type Detail = {
    notion: Notion;
    voisinage: {
      decouleDe: { slug: string; titre: string; existe: boolean; forge: string }[][];
      meneA: { slug: string; titre: string; existe: boolean; forge: string }[];
      seances: { slug: string; date: string; sujet: string }[];
    };
    lignee: { ancetres: { id: string; titre: string; forge: string; due: boolean; genre: string }[]; descendants: unknown[] };
    simulations: { slug: string; titre: string }[];
  };
  let detail = $state<Detail | null>(null);
  $effect(() => {
    const s = selection;
    detail = null;
    if (!s) return;
    const n = data.graphe.noeuds.find((x) => x.id === s);
    if (!n || n.genre !== 'notion') return;
    api<Detail>(`/api/notion/${encodeURIComponent(s)}`).then((d) => {
      if (selection === s) detail = d;
    });
  });

  const resultats = $derived(
    recherche.trim()
      ? data.graphe.noeuds
          .filter((n) => n.genre !== 'jonction' && (n.titre + ' ' + n.id).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(recherche.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')))
          .slice(0, 8)
      : []
  );
  const fragilesEnAmont = $derived(detail?.lignee.ancetres.filter((a) => a.genre === 'notion' && (a.forge === 'fragile' || a.forge === 'neuve' || a.due)) ?? []);
</script>

<div class="zone">
  <div class="outils">
    <div class="cherche">
      <input class="champ" type="search" placeholder="Trouver une notion…" bind:value={recherche} aria-label="Trouver une notion dans le graphe" enterkeyhint="search" />
      {#if resultats.length}
        <ul class="carte">
          {#each resultats as r}
            <li><button onclick={() => { selection = r.id; recherche = ''; setTimeout(() => graphe?.viser(r.id), 50); }}>{r.titre}</button></li>
          {/each}
        </ul>
      {/if}
    </div>
    <div class="puces">
      {#each data.cours as c}
        <button class="puce" class:on={coursActifs.has(c)} onclick={() => (coursActifs = basculer(coursActifs, c))}>{c}</button>
      {/each}
      <span class="sep"></span>
      {#each etats as e}
        <button class="puce forge-{e}" class:on={etatsActifs.has(e)} onclick={() => (etatsActifs = basculer(etatsActifs, e))}><i></i>{e}</button>
      {/each}
      <span class="sep"></span>
      <button class="puce" class:on={duesSeules} onclick={() => (duesSeules = !duesSeules)}>À forger</button>
      <button class="puce" class:on={fantomes} onclick={() => (fantomes = !fantomes)} title="Notions mentionnées mais sans note">Fantômes</button>
      <button class="puce" class:on={hierarchique} onclick={() => (hierarchique = !hierarchique)} title="Fondations près du grimoire, chaque cercle un cran de raisonnement plus loin">Par cercles</button>
    </div>
    <button class="bouton petit discret recentrer" onclick={() => graphe?.centrer()} title="Recentrer" aria-label="Recentrer le graphe"><Icone nom="agrandir" taille={16} /></button>
  </div>

  <div class="corps">
    <div class="toile">
      {#if data.graphe.noeuds.length === 0}
        <div class="vide">Le grimoire est vide. Après la première leçon, Merlin y consignera les notions et leurs liens.</div>
      {:else}
        <Graphe bind:this={graphe} noeuds={data.graphe.noeuds} aretes={data.graphe.aretes} bind:selection {filtre} {hierarchique} surOuvrir={(id) => goto(`/grimoire/n/${id}`)} />
        <button class="ouvrir-legende" onclick={() => (legende = !legende)} aria-expanded={legende} aria-label="Légende">{legende ? '×' : '?'}</button>
        <div class="legende muet petit-texte" class:ouverte={legende}>
          <span><i class="fleche">◎</i> fondations au centre</span>
          <span><i class="fleche">→</i> mène à</span>
          <span><i class="jonction">⊕</i> ensemble, impliquent</span>
          <span><i class="due"></i> à forger</span>
          <span><i class="piege"></i> piège vu</span>
          <span class="aide souris">double-clic : ouvrir</span>
          <span class="aide doigt">double-toucher : ouvrir</span>
        </div>
      {/if}
    </div>

    {#if selection && detail}
      {@const n = detail.notion}
      <aside class="panneau carte" bind:this={feuille}>
        <span class="poignee" aria-hidden="true" use:glisserPourFermer={{ sens: 'bas', fermer: () => (selection = null), feuille: () => feuille }}></span>
        <div class="ligne">
          <span class="etiquette forge forge-{n.forge}">{n.forge}</span>
          <span class="etiquette">{n.cours}</span>
          <span class="espace"></span>
          <button class="bouton petit discret" onclick={() => (selection = null)} aria-label="Fermer"><Icone nom="fermer" taille={16} /></button>
        </div>
        <h2>{n.titre}</h2>
        {#if n.explication}<Markdown source={n.explication} />{/if}
        <p class="muet petit-texte">
          {#if n.prochaineForge}Prochaine forge {dateRelative(n.prochaineForge)} ({n.prochaineForge}){/if}
          {#if n.derniereForge} · dernière {dateRelative(n.derniereForge)}{/if}
        </p>

        {#if fragilesEnAmont.length}
          <div class="amont">
            <strong>Fondations fragiles en amont</strong>
            <p class="muet petit-texte">Si cette notion ne tient pas, regarde d'abord ici :</p>
            {#each fragilesEnAmont as a}
              <button class="lien-notion" onclick={() => (selection = a.id)}><span class="etiquette forge forge-{a.forge}">{a.forge}</span> {a.titre}</button>
            {/each}
          </div>
        {/if}

        {#if detail.voisinage.decouleDe.length}
          <h3>Découle de</h3>
          {#each detail.voisinage.decouleDe as groupe}
            <div class="groupe">
              {#each groupe as p, i}
                {#if i > 0}<span class="plus">+</span>{/if}
                <button class="lien-notion" class:fantome={!p.existe} onclick={() => (selection = p.slug)}>{p.titre}</button>
              {/each}
            </div>
          {/each}
        {/if}
        {#if detail.voisinage.meneA.length}
          <h3>Mène à</h3>
          {#each detail.voisinage.meneA as p}
            <button class="lien-notion" class:fantome={!p.existe} onclick={() => (selection = p.slug)}>{p.titre}</button>
          {/each}
        {/if}
        {#if n.pieges.length}
          <h3>Pièges vus</h3>
          <ul class="pieges">
            {#each n.pieges as p}<li><span class="muet">{p.date} · {p.contexte}</span> {p.texte}</li>{/each}
          </ul>
        {/if}
        {#if detail.simulations.length}
          <h3>Simulations</h3>
          {#each detail.simulations as s}<a class="lien-notion" href="/simulations/{s.slug}"><Icone nom="simulation" taille={14} /> {s.titre}</a>{/each}
        {/if}

        <div class="actions">
          <a class="bouton petit" href="/grimoire/n/{n.slug}"><Icone nom="oeil" taille={15} /> Ouvrir</a>
          <a class="bouton petit" href="/salle?nouvelle=1&dire={encodeURIComponent(`Forge la notion « ${n.titre} » ([[${n.slug}]]).`)}"><Icone nom="forge" taille={15} /> Forger</a>
          <a class="bouton petit" href="/salle?nouvelle=1&dire={encodeURIComponent(`Je veux revoir « ${n.titre} » ([[${n.slug}]]) : pars de ce que je sais déjà.`)}"><Icone nom="salle" taille={15} /> Revoir</a>
        </div>
      </aside>
    {/if}
  </div>
</div>

<style>
  .zone {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .outils {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    padding: 0.6rem 1.2rem;
    border-bottom: 1px solid var(--bord);
    flex-wrap: wrap;
  }
  .cherche {
    position: relative;
    width: 240px;
  }
  .recentrer {
    margin-left: auto;
  }
  .poignee {
    display: none;
  }
  .aide.doigt {
    display: none;
  }
  @media (hover: none) {
    .aide.souris {
      display: none;
    }
    .aide.doigt {
      display: inline;
    }
  }
  .cherche .champ {
    padding: 0.35em 0.6em;
    font-size: 0.9rem;
  }
  .cherche ul {
    position: absolute;
    z-index: 5;
    top: 100%;
    left: 0;
    right: 0;
    list-style: none;
    margin: 4px 0 0;
    padding: 0.25rem;
    box-shadow: var(--ombre-forte);
  }
  .cherche li button {
    width: 100%;
    text-align: left;
    padding: 0.4rem 0.5rem;
    border: none;
    background: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 0.88rem;
  }
  .cherche li button:hover {
    background: var(--accent-doux);
  }
  .puces {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: center;
  }
  .puce {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
    padding: 0.2em 0.65em;
    border-radius: 999px;
    border: 1px solid var(--bord);
    background: var(--surface);
    font-size: 0.82rem;
    cursor: pointer;
    color: var(--encre-2);
  }
  .puce.on {
    background: var(--accent-doux);
    border-color: var(--accent);
    color: var(--accent-encre);
  }
  .puce i {
    width: 0.55em;
    height: 0.55em;
    border-radius: 50%;
    background: var(--c);
  }
  .sep {
    width: 1px;
    height: 1.2rem;
    background: var(--bord);
    margin: 0 0.2rem;
  }
  .corps {
    flex: 1;
    display: flex;
    min-height: 0;
    position: relative;
  }
  .toile {
    flex: 1;
    position: relative;
    min-width: 0;
  }
  .ouvrir-legende {
    display: none;
    place-items: center;
    position: absolute;
    right: 0.5rem;
    bottom: 0.5rem;
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 50%;
    border: 1px solid var(--bord-fort);
    background: var(--surface);
    color: var(--encre-2);
    font-family: var(--police-titre);
    font-size: 1.15rem;
    box-shadow: var(--ombre);
    cursor: pointer;
    z-index: 3;
  }
  .legende {
    position: absolute;
    left: 1rem;
    bottom: 0.8rem;
    display: flex;
    gap: 0.9rem;
    flex-wrap: wrap;
    pointer-events: none;
    background: color-mix(in srgb, var(--fond) 80%, transparent);
    padding: 0.25rem 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--bord);
  }
  .legende i {
    font-style: normal;
    display: inline-block;
    margin-right: 0.25em;
  }
  .legende .due {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px dashed var(--f-fragile);
    vertical-align: -1px;
  }
  .legende .piege {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--f-fragile);
  }
  .panneau {
    width: 380px;
    flex-shrink: 0;
    margin: 0.8rem;
    padding: 1rem 1.1rem;
    overflow-y: auto;
    border-radius: var(--r);
  }
  .panneau h2 {
    margin: 0.7rem 0 0.4rem;
    font-size: 1.15rem;
  }
  .panneau h3 {
    font-size: 0.78rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--encre-3);
    font-family: var(--police);
    margin: 1rem 0 0.35rem;
  }
  .lien-notion {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    width: 100%;
    text-align: left;
    padding: 0.35rem 0.5rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: var(--surface-2);
    cursor: pointer;
    margin-bottom: 0.3rem;
    font-size: 0.88rem;
    color: var(--encre);
    text-decoration: none;
  }
  .lien-notion:hover {
    border-color: var(--accent);
  }
  .lien-notion.fantome {
    border-style: dashed;
    color: var(--encre-3);
    background: transparent;
  }
  .groupe {
    display: flex;
    flex-direction: column;
    padding: 0.3rem;
    border-left: 2px solid var(--bord-fort);
    margin-bottom: 0.4rem;
  }
  .plus {
    font-weight: 700;
    color: var(--encre-3);
    text-align: center;
    margin: -0.15rem 0 0.15rem;
    font-size: 0.8rem;
  }
  .groupe .lien-notion {
    margin-bottom: 0.15rem;
  }
  .amont {
    margin-top: 0.8rem;
    padding: 0.6rem 0.7rem;
    background: var(--f-fragile-doux);
    border-radius: var(--r-petit);
  }
  .amont p {
    margin: 0.15rem 0 0.4rem;
  }
  .pieges {
    margin: 0;
    padding-left: 1.1rem;
    font-size: 0.88rem;
  }
  .actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-top: 1rem;
  }
  @media (max-width: 860px) {
    .outils {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.5rem;
      padding: 0.5rem 0.75rem;
    }
    .cherche {
      width: 100%;
    }
    /* Les filtres tiennent sur une rangée qui défile, au lieu de manger la moitié de l'écran */
    .puces {
      grid-column: 1 / -1;
      grid-row: 2;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      overscroll-behavior-x: contain;
      margin: 0 -0.75rem;
      padding: 0 0.75rem 0.1rem;
    }
    .puces::-webkit-scrollbar {
      display: none;
    }
    .puce {
      flex-shrink: 0;
      white-space: nowrap;
    }
    .legende {
      left: 0.5rem;
      right: 3.4rem;
      bottom: 0.5rem;
      gap: 0.4rem 0.8rem;
      font-size: 0.78rem;
      display: none;
    }
    .legende.ouverte {
      display: flex;
    }
    .ouvrir-legende {
      display: grid;
    }
    .panneau {
      position: absolute;
      inset: auto 0 0 0;
      width: auto;
      max-height: 62%;
      margin: 0;
      padding-top: 0;
      z-index: 4;
      border-radius: 18px 18px 0 0;
      border-bottom: none;
      box-shadow: var(--ombre-forte);
      overscroll-behavior: contain;
      animation: monte 0.22s ease-out;
    }
    .poignee {
      display: block;
      position: sticky;
      top: 0;
      z-index: 1;
      margin: 0 -1.1rem 0.2rem;
      width: calc(100% + 2.2rem);
      background: var(--surface);
    }
  }
</style>
