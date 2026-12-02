<script lang="ts">
  import { goto, invalidateAll } from '$app/navigation';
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
      invalidateAll();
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
  const parler = $derived(`Parlons de la simulation « ${data.sim.titre} » (${data.sim.slug}) : je viens de jouer avec.`);
</script>

<svelte:head><title>{data.sim.titre} · Simulations</title></svelte:head>

<div class="page">
  <p class="muet petit-texte"><a href="/simulations">Simulations</a> / {data.sim.slug}</p>
  <header class="ligne entete">
    <div>
      <h1>{data.sim.titre}</h1>
      <p class="muet petit-texte">{data.sim.mode === 'html' ? 'HTML libre (bac à sable)' : data.sim.composant} · {data.sim.auteur === 'merlin' ? 'Merlin' : 'toi'} · {dateRelative(data.sim.cree)}</p>
    </div>
    <span class="espace"></span>
    <a class="bouton" href="/salle?nouvelle=1&dire={encodeURIComponent(parler)}"><Icone nom="salle" /> En parler à Merlin</a>
    <button class="bouton" onclick={() => (editer ? (editer = false) : ouvrirEdition())}><Icone nom="code" /> Paramètres</button>
    <button class="bouton discret danger" onclick={supprimer} aria-label="Supprimer"><Icone nom="poubelle" /></button>
  </header>

  {#if data.notions.length}
    <div class="ligne notions">
      {#each data.notions as n}<a class="wl" class:fantome={!n.existe} href="/grimoire/n/{n.slug}">{n.titre}</a>{/each}
    </div>
  {/if}

  {#if editer}
    <div class="edition carte">
      <textarea class="champ mono" bind:value={json} rows="14" spellcheck="false"></textarea>
      {#if erreur}<p class="err">{erreur}</p>{/if}
      <div class="ligne"><button class="bouton principal petit" onclick={enregistrer}>Appliquer</button><button class="bouton petit discret" onclick={() => (editer = false)}>Annuler</button></div>
    </div>
  {/if}

  <section class="carte scene"><SimulationVue sim={data.sim} /></section>
</div>

<style>
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
  }
  .entete {
    flex-wrap: wrap;
    align-items: flex-start;
  }
  h1 {
    margin: 0;
  }
  .notions {
    flex-wrap: wrap;
    margin: 0.6rem 0 0.8rem;
  }
  a.wl {
    color: var(--accent-encre);
    background: var(--accent-doux);
    padding: 0.1em 0.5em;
    border-radius: 4px;
    text-decoration: none;
    font-size: 0.88rem;
  }
  a.wl.fantome {
    background: transparent;
    border: 1px dashed var(--f-fantome);
    color: var(--encre-3);
  }
  .scene {
    padding: 1.2rem;
    margin-top: 0.8rem;
  }
  @media (max-width: 640px) {
    .scene {
      padding: 0.8rem 0.7rem;
      margin-left: -0.25rem;
      margin-right: -0.25rem;
    }
    .entete > div {
      flex-basis: 100%;
    }
  }
  .edition {
    padding: 0.8rem;
    margin-top: 0.8rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  textarea {
    font-size: 0.85rem;
    resize: vertical;
  }
  .err {
    color: var(--danger);
    margin: 0;
  }
</style>
