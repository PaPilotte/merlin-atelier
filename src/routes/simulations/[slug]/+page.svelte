<script lang="ts">
  import { goto, refreshAll } from '$app/navigation';
  import SimulationVue from '#lib/components/SimulationVue.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import { toast } from '#lib/client/direct.svelte.ts';

  let { data } = $props();
  let editer = $state(false);
  let json = $state('');
  let erreur = $state('');

  function ouvrirEdition() {
    json = JSON.stringify(data.sim.mode === 'html' ? { html: data.sim.html } : data.sim.params ?? {}, null, 2);
    erreur = '';
    editer = true;
  }
  async function enregistrer() {
    try {
      const v = JSON.parse(json);
      await api('/api/simulations', {
        method: 'POST',
        json: { ...data.sim, slug: data.sim.slug, ...(data.sim.mode === 'html' ? { html: v.html } : { params: v }), auteur: data.sim.auteur }
      });
      editer = false;
      refreshAll();
    } catch (e) {
      erreur = (e as Error).message;
    }
  }
  async function supprimer() {
    if (!confirm(`Supprimer « ${data.sim.titre} » ?`)) return;
    await api(`/api/simulations?slug=${data.sim.slug}`, { method: 'DELETE' });
    toast('Simulation supprimée');
    goto('/simulations');
  }
  let scene: HTMLElement | undefined = $state();
  let pleinEcran = $state(false);
  function basculerPleinEcran() {
    if (document.fullscreenElement) document.exitFullscreen();
    else scene?.requestFullscreen?.();
  }
  $effect(() => {
    const f = () => (pleinEcran = !!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  });
  const parler = $derived(`Parlons de la simulation « ${data.sim.titre} » (${data.sim.slug}) : je viens de jouer avec.`);
</script>

<svelte:head><title>{data.sim.titre} · Simulations</title></svelte:head>

<div class="page">
  <header class="entete">
    <a class="retour muet petit-texte" href="/simulations" title="Toutes les simulations">&lsaquo; Simulations</a>
    <h1>{data.sim.titre}</h1>
    <span class="meta muet petit-texte">{data.sim.mode === 'html' ? 'HTML libre' : data.sim.composant} · {data.sim.auteur === 'merlin' ? 'Merlin' : 'toi'} · {dateRelative(data.sim.cree)}</span>
    {#each data.notions as n}<a class="wl" class:fantome={!n.existe} href="/grimoire/n/{n.slug}">{n.titre}</a>{/each}
    <span class="espace"></span>
    <button class="bouton petit" onclick={basculerPleinEcran} title="Plein écran (Échap pour sortir)"><Icone nom="agrandir" taille={15} /> Plein écran</button>
    <a class="bouton petit" href="/salle?nouvelle=1&dire={encodeURIComponent(parler)}"><Icone nom="salle" taille={15} /> En parler à Merlin</a>
    <button class="bouton petit" onclick={() => (editer ? (editer = false) : ouvrirEdition())}><Icone nom="code" taille={15} /> {editer ? 'Revenir' : 'Paramètres'}</button>
    <button class="bouton petit discret danger" onclick={supprimer} aria-label="Supprimer"><Icone nom="poubelle" taille={15} /></button>
  </header>
  {#if data.sim.description}<p class="desc muet petit-texte" title={data.sim.description}>{data.sim.description}</p>{/if}

  <section class="scene" class:plein={pleinEcran} bind:this={scene}>
    {#if editer}
      <div class="edition">
        <textarea class="champ mono" bind:value={json} spellcheck="false"></textarea>
        {#if erreur}<p class="err">{erreur}</p>{/if}
        <div class="ligne"><button class="bouton principal petit" onclick={enregistrer}>Appliquer</button><button class="bouton petit discret" onclick={() => (editer = false)}>Annuler</button></div>
      </div>
    {:else}
      <SimulationVue sim={data.sim} remplir />
    {/if}
  </section>
</div>

<style>
  /* Plein cadre : la page occupe exactement la fenêtre ; seule la simulation défile (au besoin). */
  .page {
    display: flex;
    flex-direction: column;
    height: calc(100dvh - var(--bas-mobile, 0px) - env(safe-area-inset-top, 0px));
    padding: 0.55rem 0.9rem 0.7rem;
    overflow: hidden;
  }
  .entete {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.7rem;
    flex-shrink: 0;
  }
  .retour {
    text-decoration: none;
  }
  h1 {
    margin: 0;
    font-size: 1.15rem;
    line-height: 1.2;
  }
  .meta {
    white-space: nowrap;
  }
  .desc {
    margin: 0.2rem 0 0;
    flex-shrink: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  a.wl {
    color: var(--accent-encre);
    background: var(--accent-doux);
    padding: 0.05em 0.5em;
    border-radius: 4px;
    text-decoration: none;
    font-size: 0.82rem;
  }
  a.wl.fantome {
    background: transparent;
    border: 1px dashed var(--f-fantome);
    color: var(--encre-3);
  }
  .scene {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    margin-top: 0.5rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    overflow: auto;
    background: #1a1a22;
  }
  .scene.plein {
    border: none;
    border-radius: 0;
  }
  .edition {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.8rem;
    background: var(--surface);
  }
  textarea {
    flex: 1;
    min-height: 0;
    font-size: 0.85rem;
    resize: none;
  }
  .err {
    color: var(--danger);
    margin: 0;
  }
  @media (max-width: 640px) {
    .meta {
      display: none;
    }
  }
</style>
