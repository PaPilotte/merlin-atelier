<script lang="ts">
  import { page } from '$app/state';
  import { dateRelative } from '#lib/client/api.ts';

  let { data } = $props();
  let q = $state('');
  let cours = $state(page.url.searchParams.get('cours') ?? '');
  let etat = $state('');
  let duesSeules = $state(page.url.searchParams.get('filtre') === 'dues');
  let tri = $state<'prochaine' | 'titre' | 'etat' | 'pieges' | 'modifie'>('prochaine');

  const ordreEtat: Record<string, number> = { neuve: 0, fragile: 1, solide: 2, maîtrisée: 3 };
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const listeCours = $derived([...new Set(data.notions.map((n) => n.cours))].sort());
  const liste = $derived(
    data.notions
      .filter((n) => (!q || norm(n.titre + ' ' + n.slug).includes(norm(q))) && (!cours || n.cours === cours) && (!etat || n.forge === etat) && (!duesSeules || (n.prochaineForge && n.prochaineForge <= data.aujourdhui)))
      .sort((a, b) => {
        switch (tri) {
          case 'titre': return a.titre.localeCompare(b.titre, 'fr');
          case 'etat': return (ordreEtat[a.forge] ?? 9) - (ordreEtat[b.forge] ?? 9);
          case 'pieges': return b.pieges - a.pieges;
          case 'modifie': return b.modifie - a.modifie;
          default: return (a.prochaineForge || '9999').localeCompare(b.prochaineForge || '9999');
        }
      })
  );
</script>

<div class="page">
  <div class="filtres">
    <input class="champ" placeholder="Filtrer…" bind:value={q} aria-label="Filtrer les notions" />
    <select class="champ" bind:value={cours} aria-label="Cours"><option value="">Tous les cours</option>{#each listeCours as c}<option>{c}</option>{/each}</select>
    <select class="champ" bind:value={etat} aria-label="État"><option value="">Tous les états</option>{#each ['neuve', 'fragile', 'solide', 'maîtrisée'] as e}<option>{e}</option>{/each}</select>
    <label class="ligne petit-texte"><input type="checkbox" bind:checked={duesSeules} /> À forger</label>
    <select class="champ" bind:value={tri} aria-label="Trier par">
      <option value="prochaine">Prochaine forge</option><option value="titre">Titre</option><option value="etat">État</option><option value="pieges">Pièges</option><option value="modifie">Modifiées récemment</option>
    </select>
  </div>
  <p class="muet petit-texte">{liste.length} notion{liste.length > 1 ? 's' : ''}</p>
  <div class="liste carte">
    {#each liste as n (n.slug)}
      <a class="rang" href="/grimoire/n/{n.slug}">
        <span class="etiquette forge forge-{n.forge}">{n.forge}</span>
        <span class="titre">{n.titre}{#if n.type === 'fondation'}<small class="muet"> · fondation</small>{/if}</span>
        <span class="muet petit-texte cours">{n.cours}</span>
        <span class="petit-texte pieges" title="Pièges vus">{n.pieges ? `⚑ ${n.pieges}` : ''}</span>
        <span class="petit-texte quand" class:due={n.prochaineForge && n.prochaineForge <= data.aujourdhui}>{n.prochaineForge ? dateRelative(n.prochaineForge) : '—'}</span>
      </a>
    {:else}
      <p class="vide">Aucune notion ne correspond.</p>
    {/each}
  </div>
</div>

<style>
  .page {
    max-width: 1100px;
    margin: 0 auto;
    padding: 1.2rem 1.4rem 3rem;
    width: 100%;
  }
  .filtres {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    align-items: center;
  }
  .filtres .champ {
    width: auto;
    padding: 0.35em 0.6em;
    font-size: 0.9rem;
  }
  .filtres input.champ {
    flex: 1;
    min-width: 180px;
  }
  .liste {
    overflow: hidden;
  }
  .rang {
    display: grid;
    grid-template-columns: 6.5rem 1fr 7rem 3rem 7rem;
    gap: 0.8rem;
    align-items: center;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--bord);
    text-decoration: none;
    color: var(--encre);
  }
  .rang:last-child {
    border-bottom: none;
  }
  .rang:hover {
    background: var(--surface-2);
  }
  .titre {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pieges {
    color: var(--f-fragile);
  }
  .quand {
    text-align: right;
    color: var(--encre-2);
  }
  .quand.due {
    color: var(--f-fragile);
    font-weight: 600;
  }
  @media (max-width: 700px) {
    .rang {
      grid-template-columns: auto 1fr auto;
    }
    .cours,
    .pieges {
      display: none;
    }
    .page {
      padding: 1rem;
    }
  }
</style>
