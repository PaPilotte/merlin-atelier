<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import SimulationVue from '#lib/components/SimulationVue.svelte';
  import { api } from '#lib/client/api.ts';
  import type { Simulation } from '#lib/shared/types.ts';

  let { data } = $props();
  let composant = $state(page.url.searchParams.get('composant') ?? 'transformation-2d');
  let titre = $state('');
  let description = $state('');
  let notions = $state<string[]>([]);
  let json = $state('');
  let erreur = $state('');
  const def = $derived(data.composants.find((c) => c.nom === composant)!);
  $effect(() => {
    json = JSON.stringify(def.exemple, null, 2);
  });
  const params = $derived.by(() => {
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  });
  const apercu = $derived<Simulation | null>(
    params ? { slug: 'apercu', titre, description, mode: 'composant', composant, params, notions: [], cree: json, auteur: 'pat' } : null
  );
  async function creer() {
    erreur = '';
    try {
      const s = await api<Simulation>('/api/simulations', { method: 'POST', json: { titre: titre || def.titre, description, mode: 'composant', composant, params, notions } });
      goto(`/simulations/${s.slug}`);
    } catch (e) {
      erreur = (e as Error).message;
    }
  }
</script>

<div class="page">
  <h1>Nouvelle simulation</h1>
  <div class="colonnes">
    <div class="formulaire carte">
      <label>Composant
        <select class="champ" bind:value={composant}>{#each data.composants as c}<option value={c.nom}>{c.titre}</option>{/each}</select>
      </label>
      <p class="muet petit-texte">{def.pour}</p>
      <label>Titre <input class="champ" bind:value={titre} placeholder={def.titre} /></label>
      <label>Quoi observer, quoi prédire <input class="champ" bind:value={description} /></label>
      <label>Notions illustrées
        <select class="champ" multiple bind:value={notions} size="5">{#each data.notions as n}<option value={n.slug}>{n.titre}</option>{/each}</select>
      </label>
      <label>Paramètres (JSON)
        <textarea class="champ mono" rows="12" bind:value={json} spellcheck="false"></textarea>
      </label>
      {#if !params}<p class="err">JSON invalide.</p>{/if}
      <details class="petit-texte"><summary>Paramètres acceptés</summary>
        <dl>{#each Object.entries(def.params) as [k, v]}<dt class="mono">{k}</dt><dd>{v}</dd>{/each}</dl>
      </details>
      {#if erreur}<p class="err">{erreur}</p>{/if}
      <button class="bouton principal" disabled={!params} onclick={creer}>Enregistrer dans le grimoire</button>
    </div>
    <div class="carte apercu">
      {#if apercu}<SimulationVue sim={apercu} />{/if}
    </div>
  </div>
</div>

<style>
  .page {
    max-width: 1280px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
  }
  .colonnes {
    display: grid;
    grid-template-columns: 360px minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }
  .formulaire {
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.88rem;
    font-weight: 500;
  }
  textarea {
    font-size: 0.82rem;
  }
  .apercu {
    padding: 1.2rem;
  }
  .err {
    color: var(--danger);
    margin: 0;
    font-size: 0.88rem;
  }
  dl {
    margin: 0.4rem 0 0;
  }
  dt {
    font-weight: 600;
    margin-top: 0.4rem;
  }
  dd {
    margin: 0;
    color: var(--encre-2);
  }
  @media (max-width: 900px) {
    .colonnes {
      grid-template-columns: minmax(0, 1fr);
    }
    .apercu {
      padding: 0.8rem 0.7rem;
    }
  }
</style>
