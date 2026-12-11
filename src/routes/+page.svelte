<script lang="ts">
  import { page } from '$app/state';
  import { refreshAll } from '$app/navigation';
  import { api, dateLongue, dateRelative } from '#lib/client/api.ts';
  import { direct } from '#lib/client/direct.svelte.ts';
  import Icone from '#lib/components/Icone.svelte';
  import BarreForge from '#lib/components/BarreForge.svelte';
  import CarteBriefing from '#lib/components/CarteBriefing.svelte';

  let { data } = $props();
  const r = $derived(data.resume);
  const aujourdhui = $derived(new Date(r.aujourdhui + 'T12:00:00').toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' }));
  const problemes = $derived(r.anomalies.filter((a) => a.gravite !== 'info'));
  let voirInfos = $state(false);

  // 14 prochains jours de forge
  const jours = $derived.by(() => {
    const out: { date: string; n: number; jour: string }[] = [];
    const d0 = new Date(r.aujourdhui + 'T12:00:00');
    const parDate = new Map(r.calendrier.map((c) => [c.date, c.n]));
    for (let i = 0; i < 14; i++) {
      const d = new Date(d0);
      d.setDate(d.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      out.push({ date: iso, n: i === 0 ? r.dues.length : parDate.get(iso) ?? 0, jour: d.toLocaleDateString('fr-CA', { weekday: 'narrow' }) });
    }
    return out;
  });
  const maxJour = $derived(Math.max(1, ...jours.map((j) => j.n)));

  async function changerPastille(v: string) {
    await api('/api/reglages', { method: 'POST', json: { pastilleForge: v } }).catch(() => {});
    refreshAll();
  }
  // Le tableau montre les notions à forger : la pastille du grimoire peut s'éteindre.
  $effect(() => {
    if (page.data.pastilleForge > 0 && page.data.modePastille === 'nouvelles')
      api('/api/reglages', { method: 'POST', json: { duesVues: true } })
        .then(() => refreshAll())
        .catch(() => {});
  });

  async function toutLu() {
    await api('/api/notifications', { method: 'POST', json: { toutLu: true } });
    direct.nonLues = 0;
    refreshAll();
  }
</script>

<div class="page">
  <header class="entete">
    <div>
      <p class="muet date">{aujourdhui}</p>
      <h1>
        {#if r.total === 0}Le grimoire attend sa première notion.
        {:else if r.dues.length === 0}Rien à forger aujourd'hui.
        {:else}{r.dues.length} notion{r.dues.length > 1 ? 's' : ''} à forger{#if r.enRetard}<span class="retard"> · {r.enRetard} en retard</span>{/if}
        {/if}
      </h1>
    </div>
    <div class="actions">
      {#if r.dues.length}
        <a class="bouton principal" href="/salle?nouvelle=1&dire=Forge."><Icone nom="forge" /> Forger maintenant</a>
      {/if}
      <a class="bouton" href="/salle?nouvelle=1"><Icone nom="salle" /> Nouvelle séance</a>
    </div>
  </header>

  {#if data.briefings.length}
    <CarteBriefing briefings={data.briefings} voixServeur={page.data.voixServeur} voixInitiale={page.data.voix} />
  {/if}

  {#if !data.hermes.ok}
    <div class="alerte carte">
      <Icone nom="attention" />
      <div>
        <strong>Merlin ne répond pas.</strong>
        <span class="muet">{data.hermes.detail}. Vérifie que la passerelle du profil tourne (<code>merlin gateway</code>) avec <code>API_SERVER_ENABLED=true</code>.</span>
      </div>
    </div>
  {/if}

  {#if page.url.searchParams.has('boite') || data.notifications.some((n) => !n.lue)}
    <section class="carte boite">
      <div class="ligne"><h2>La boîte de Merlin</h2><span class="espace"></span>
        {#if data.notifications.some((n) => !n.lue)}<button class="bouton petit discret" onclick={toutLu}>Tout marquer lu</button>{/if}
      </div>
      {#each data.notifications as n (n.id)}
        <article class:nonlue={!n.lue} class={n.niveau}>
          <div class="ligne"><strong>{n.titre}</strong><span class="espace"></span><span class="muet petit-texte">{dateRelative(n.cree)}</span></div>
          <p>{n.message}</p>
        </article>
      {:else}
        <p class="muet">Aucun message. Le message du matin et la revue du dimanche arriveront ici.</p>
      {/each}
    </section>
  {/if}

  <div class="grille">
    <section class="carte bloc dues">
      <div class="ligne">
        <h2>À forger</h2>
        <span class="espace"></span>
        <label class="muet petit-texte choix-pastille" title="Pastille rouge sur l'onglet Grimoire">
          Pastille
          <select class="champ" value={page.data.modePastille} onchange={(e) => changerPastille((e.target as HTMLSelectElement).value)}>
            <option value="nouvelles">nouvelles seulement</option>
            <option value="toutes">toutes</option>
            <option value="aucune">aucune</option>
          </select>
        </label>
      </div>
      {#each r.dues.slice(0, 10) as n (n.slug)}
        <a class="notion" href="/grimoire/n/{n.slug}">
          <span class="etiquette forge forge-{n.forge}">{n.forge}</span>
          <span class="titre">{n.titre}</span>
          <span class="muet petit-texte quand" class:enretard={n.prochaineForge < r.aujourdhui}>{n.prochaineForge < r.aujourdhui ? dateRelative(n.prochaineForge) : n.cours}</span>
        </a>
      {:else}
        <p class="muet">Tout est à jour. {r.calendrier[0] ? `Prochaine forge ${dateRelative(r.calendrier[0].date)} (${r.calendrier[0].n}).` : ''}</p>
      {/each}
      {#if r.dues.length > 10}<a href="/grimoire/notions?filtre=dues" class="petit-texte">et {r.dues.length - 10} autres…</a>{/if}

      <div class="calendrier" aria-label="Forges des 14 prochains jours">
        {#each jours as j, i}
          <div class="jour" title="{dateLongue(j.date)} : {j.n} notion{j.n > 1 ? 's' : ''}">
            <div class="colonne"><div class="rempli" class:auj={i === 0} style="height:{(j.n / maxJour) * 100}%"></div></div>
            <span>{j.jour}</span>
          </div>
        {/each}
      </div>
    </section>

    <section class="carte bloc">
      <h2>Le grimoire</h2>
      <p class="muet petit-texte">{r.total} notion{r.total > 1 ? 's' : ''}</p>
      <BarreForge parEtat={r.parEtat} total={r.total} legende />
      <div class="cours">
        {#each r.parCours as c (c.cours)}
          <a class="ligne-cours" href="/grimoire/notions?cours={encodeURIComponent(c.cours)}">
            <span class="code">{c.cours}</span>
            <BarreForge parEtat={c.parEtat} total={c.total} />
            <span class="muet petit-texte">{c.total}</span>
          </a>
        {/each}
      </div>
      <div class="ligne liens">
        <a class="bouton petit" href="/grimoire"><Icone nom="graphe" taille={15} /> Carte</a>
        <a class="bouton petit" href="/grimoire/carte"><Icone nom="grimoire" taille={15} /> Sommaire</a>
      </div>
    </section>

    <section class="carte bloc">
      <h2>Pièges récents</h2>
      {#each r.piegesRecents as p}
        <a class="piege" href="/grimoire/n/{p.slug}">
          <span class="texte">« {p.texte} »</span>
          <span class="muet petit-texte">{p.titre} · {p.date ? dateRelative(p.date) : ''}</span>
        </a>
      {:else}
        <p class="muet">Aucun piège consigné. Ils apparaîtront après les premières forges : c'est l'or du grimoire.</p>
      {/each}
    </section>

    <section class="carte bloc">
      <h2>Reprendre</h2>
      {#each data.conversations as c (c.id)}
        <a class="reprise" href="/salle/{c.id}"><Icone nom="salle" taille={15} /> <span>{c.titre}</span> <span class="muet petit-texte">{dateRelative(c.maj)}</span></a>
      {/each}
      {#each r.seancesRecentes as s (s.slug)}
        <a class="reprise" href="/grimoire/s/{s.slug}"><Icone nom="histoire" taille={15} /> <span>{s.sujet}</span> <span class="muet petit-texte">{s.type || 'séance'} · {dateRelative(s.date)}</span></a>
      {/each}
      {#if !data.conversations.length && !r.seancesRecentes.length}<p class="muet">Pas encore de séance.</p>{/if}
      {#if data.depotsNonLus}<a class="reprise" href="/depot"><Icone nom="depot" taille={15} /> <span>{data.depotsNonLus} pièce{data.depotsNonLus > 1 ? 's' : ''} pas encore vue{data.depotsNonLus > 1 ? 's' : ''} par Merlin</span></a>{/if}
      {#each data.simulations as s (s.slug)}
        <a class="reprise" href="/simulations/{s.slug}"><Icone nom="simulation" taille={15} /> <span>{s.titre}</span> <span class="muet petit-texte">simulation</span></a>
      {/each}
    </section>
  </div>

  {#if r.anomalies.length}
    <section class="carte bloc soin">
      <div class="ligne">
        <h2>Soin du grimoire</h2>
        <span class="espace"></span>
        <button class="bouton petit discret" onclick={() => (voirInfos = !voirInfos)}>{voirInfos ? 'Masquer' : 'Voir'} les remarques mineures ({r.anomalies.length - problemes.length})</button>
      </div>
      <p class="muet petit-texte">Liens à compléter des deux côtés, dates illisibles, notions trop longues. Tu peux corriger toi-même ou demander à Merlin de « soigner le grimoire ».</p>
      <ul>
        {#each voirInfos ? r.anomalies : problemes as a}
          <li class={a.gravite}>{#if a.slug}<a href="/grimoire/n/{a.slug}">{a.slug}</a> · {/if}{a.message}</li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .choix-pastille {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .choix-pastille select {
    padding: 0.2em 0.4em;
    font-size: 0.85rem;
  }
  .page {
    max-width: 1180px;
    margin: 0 auto;
    padding: 1.6rem 1.4rem 3rem;
  }
  .entete {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.3rem;
  }
  .date {
    margin: 0 0 0.2rem;
    font-style: italic;
  }
  .date::first-letter {
    text-transform: uppercase;
  }
  h1 {
    margin: 0;
    font-size: 2.2rem;
    text-wrap: balance;
  }
  .retard {
    color: var(--f-fragile);
    font-size: 0.7em;
  }
  .actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .alerte {
    display: flex;
    gap: 0.7rem;
    padding: 0.8rem 1rem;
    margin-bottom: 1rem;
    border-color: var(--danger);
    background: var(--danger-doux);
    color: var(--danger);
  }
  .alerte span {
    display: block;
  }
  .grille {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
  .bloc {
    padding: 1.1rem 1.2rem;
  }
  .bloc h2 {
    margin-bottom: 0.6rem;
  }
  .notion,
  .reprise,
  .piege {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0.5rem;
    margin: 0 -0.5rem;
    border-radius: var(--r-petit);
    text-decoration: none;
    color: var(--encre);
  }
  .notion:hover,
  .reprise:hover,
  .piege:hover {
    background: var(--surface-2);
  }
  .notion .titre,
  .reprise span:nth-child(2) {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .quand.enretard {
    color: var(--f-fragile);
  }
  .piege {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
  }
  .piege .texte {
    font-family: var(--police-titre);
    font-style: italic;
    font-size: 1.05rem;
  }
  .calendrier {
    display: grid;
    grid-template-columns: repeat(14, 1fr);
    gap: 4px;
    margin-top: 1rem;
    padding-top: 0.8rem;
    border-top: 1px solid var(--bord);
  }
  .jour {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    font-size: 0.68rem;
    color: var(--encre-3);
    text-transform: uppercase;
  }
  .colonne {
    width: 100%;
    height: 42px;
    display: flex;
    align-items: flex-end;
    background: var(--fond-2);
    border-radius: 3px;
  }
  .rempli {
    width: 100%;
    min-height: 0;
    background: linear-gradient(180deg, var(--or), color-mix(in srgb, var(--or) 50%, transparent));
    border-radius: 3px;
    opacity: 0.7;
  }
  .rempli.auj {
    background: linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 60%, transparent));
    box-shadow: 0 0 10px color-mix(in srgb, var(--accent) 45%, transparent);
    opacity: 1;
  }
  .cours {
    margin-top: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .ligne-cours {
    display: grid;
    grid-template-columns: 6.5rem 1fr 2rem;
    align-items: center;
    gap: 0.6rem;
    text-decoration: none;
    color: var(--encre);
    padding: 0.15rem 0;
  }
  .ligne-cours .code {
    font-weight: 600;
    font-size: 0.88rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .liens {
    margin-top: 1rem;
  }
  .boite {
    padding: 1rem 1.2rem;
    margin-bottom: 1rem;
  }
  .boite article {
    padding: 0.6rem 0.8rem;
    border-left: 3px solid var(--bord-fort);
    margin: 0.5rem 0;
    background: var(--surface-2);
    border-radius: 0 var(--r-petit) var(--r-petit) 0;
  }
  .boite article.nonlue {
    border-left-color: var(--accent);
  }
  .boite article.rappel.nonlue {
    border-left-color: var(--or);
  }
  .boite article p {
    margin: 0.25rem 0 0;
    white-space: pre-line;
  }
  .soin {
    margin-top: 1rem;
  }
  .soin ul {
    margin: 0;
    padding-left: 1.1rem;
    font-size: 0.9rem;
  }
  .soin li.erreur {
    color: var(--danger);
  }
  .soin li.attention::marker {
    color: var(--f-fragile);
  }
  @media (max-width: 860px) {
    .grille {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.8rem;
    }
    .page {
      padding: 1.1rem 0.75rem 2rem;
    }
    .entete {
      margin-bottom: 1rem;
    }
    h1 {
      font-size: 1.7rem;
    }
    .actions {
      width: 100%;
    }
    .actions .bouton {
      flex: 1;
      justify-content: center;
    }
    .bloc {
      padding: 1rem 0.95rem;
    }
    .notion,
    .reprise,
    .piege {
      padding: 0.55rem 0.5rem;
    }
    .ligne-cours {
      grid-template-columns: 5.5rem 1fr 1.6rem;
    }
  }
</style>
