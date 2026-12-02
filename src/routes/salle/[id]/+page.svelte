<script lang="ts">
  import { goto, invalidateAll, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, tick } from 'svelte';
  import Message from '#lib/components/Message.svelte';
  import Composeur from '#lib/components/Composeur.svelte';
  import Panneau from '#lib/components/Panneau.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import { ecouter, toast } from '#lib/client/direct.svelte.ts';
  import { lirePosition, lireQcm } from '#lib/markdown.ts';
  import type { Cible, MessageChat } from '#lib/shared/types.ts';

  let { data } = $props();

  let messages = $state<MessageChat[]>([]);
  let enCours = $state(false);
  type Direct = { contenu: string; outils: { id: string; nom: string; resume: string; fini: boolean }[]; commentaires: string[]; reflechit: boolean };
  let direct = $state<Direct | null>(null);
  let cibles = $state<Cible[]>([]);
  let cibleActive = $state(0);
  let panneauOuvert = $state(false);
  let listeOuverte = $state(false);
  let qcmEvt = $state<{ question: string; options: { lettre: string; texte: string }[]; apres: number } | null>(null);
  let progEvt = $state<{ etape: number; total: number; nom: string; apres: number } | null>(null);
  let epreuve = $state(false);
  let lettre = $state('');
  let composeur: Composeur;
  let fil: HTMLDivElement;
  let collerEnBas = true;
  let source: EventSource | null = null;
  let renommer = $state(false);
  let titre = $state('');

  const existants = $derived(new Set(Object.keys(data.titres)));

  // Changement de séance : on repart des données du serveur.
  let idCourant = '';
  $effect(() => {
    if (data.conversation.id !== idCourant) {
      idCourant = data.conversation.id;
      source?.close();
      messages = data.messages;
      enCours = data.enCours;
      direct = null;
      qcmEvt = null;
      progEvt = null;
      titre = data.conversation.titre;
      if (enCours) suivre();
      tick().then(() => defiler(true));
    }
  });

  const dernierAssistant = $derived([...messages].reverse().find((m) => m.role === 'assistant'));
  const position = $derived.by(() => {
    if (progEvt && progEvt.apres >= messages.length) return progEvt;
    for (const m of [...messages].reverse()) {
      if (m.role !== 'assistant') continue;
      const p = lirePosition(m.contenu);
      if (p) return p;
    }
    return progEvt;
  });
  const qcm = $derived.by(() => {
    if (enCours) return null;
    if (qcmEvt && qcmEvt.apres >= messages.length - 1) return qcmEvt.options;
    const dernier = messages.at(-1);
    if (dernier?.role !== 'assistant') return null;
    return lireQcm(dernier.contenu);
  });
  $effect(() => {
    if (qcm) epreuve = true;
  });

  function defiler(forcer = false) {
    if (!fil) return;
    if (forcer || collerEnBas) fil.scrollTop = fil.scrollHeight;
  }
  function surDefilement() {
    collerEnBas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 80;
  }

  async function recharger() {
    const r = await api<{ messages: MessageChat[]; enCours: boolean }>(`/api/salle/${data.conversation.id}`);
    messages = r.messages;
    await tick();
    defiler();
  }

  function suivre() {
    source?.close();
    enCours = true;
    direct = { contenu: '', outils: [], commentaires: [], reflechit: false };
    const id = data.conversation.id;
    source = new EventSource(`/api/salle/${id}/flux`);
    source.onmessage = async (ev) => {
      const t = JSON.parse(ev.data);
      if (!direct || id !== data.conversation.id) return;
      switch (t.t) {
        case 'delta':
          direct.contenu += t.texte;
          direct.reflechit = false;
          break;
        case 'outil': {
          const o = direct.outils.find((x) => x.id === t.id);
          if (o) Object.assign(o, { nom: t.nom, resume: t.resume });
          else direct.outils.push({ id: t.id, nom: t.nom, resume: t.resume, fini: false });
          break;
        }
        case 'outil_fin': {
          const o = direct.outils.find((x) => x.id === t.id);
          if (o) o.fini = true;
          break;
        }
        case 'commentaire':
          direct.commentaires.push(t.texte);
          break;
        case 'reflexion':
          direct.reflechit = true;
          break;
        case 'erreur':
          toast('Merlin', t.message, 'alerte');
          break;
        case 'fin':
        case 'aucun':
          source?.close();
          source = null;
          await recharger();
          direct = null;
          enCours = false;
          invalidateAll();
          return;
      }
      await tick();
      defiler();
    };
    source.onerror = () => {
      // Le navigateur se reconnecte tout seul ; le serveur rejoue les trames déjà reçues.
      if (direct) direct.contenu = '';
      if (direct) direct.outils = [];
    };
  }

  async function envoyer(texte: string, pieces: string[]): Promise<boolean> {
    try {
      const temporaire: MessageChat = {
        id: -Date.now(),
        conversation: data.conversation.id,
        role: 'user',
        contenu: texte,
        outils: [],
        pieces: [],
        cree: new Date().toISOString(),
        statut: 'ok'
      };
      messages = [...messages, temporaire];
      collerEnBas = true;
      await tick();
      defiler(true);
      await api(`/api/salle/${data.conversation.id}`, { method: 'POST', json: { texte, pieces } });
      qcmEvt = null;
      epreuve = false;
      suivre();
      recharger(); // récupère les pièces jointes du message
      return true;
    } catch (e) {
      messages = messages.filter((m) => m.id > 0);
      toast('Envoi impossible', (e as Error).message, 'alerte');
      return false;
    }
  }

  async function arreter() {
    await api(`/api/salle/${data.conversation.id}/stop`, { method: 'POST' }).catch(() => {});
  }

  function afficher(c: Cible) {
    const cle = JSON.stringify(c);
    const i = cibles.findIndex((x) => JSON.stringify(x) === cle);
    if (i >= 0) cibleActive = i;
    else {
      cibles = [...cibles.slice(-7), c];
      cibleActive = cibles.length - 1;
    }
    panneauOuvert = true;
  }

  // Liens [[notion]] dans le chat : ouverts dans le panneau (Ctrl/Cmd+clic : nouvelle page).
  function clicFil(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest('a.wl') as HTMLAnchorElement | null;
    if (!a || e.metaKey || e.ctrlKey || a.classList.contains('fantome')) return;
    const slug = a.dataset.slug;
    if (!slug) return;
    e.preventDefault();
    afficher({ genre: 'notion', slug });
  }

  async function nouvelle(dire = '') {
    const r = await api<{ id: string }>('/api/salle', { method: 'POST', json: {} });
    await goto(`/salle/${r.id}${dire ? `?dire=${encodeURIComponent(dire)}` : ''}`);
    listeOuverte = false;
  }
  async function enregistrerTitre() {
    renommer = false;
    if (titre.trim() && titre !== data.conversation.titre) {
      await api(`/api/salle/${data.conversation.id}`, { method: 'PATCH', json: { titre } });
      invalidateAll();
    }
  }
  async function epingler() {
    await api(`/api/salle/${data.conversation.id}`, { method: 'PATCH', json: { epinglee: !data.conversation.epinglee } });
    invalidateAll();
  }
  async function supprimer() {
    if (!confirm("Effacer cette séance de l'Atelier ? (L'historique reste dans les sessions Hermes.)")) return;
    await api(`/api/salle/${data.conversation.id}`, { method: 'DELETE' });
    goto('/salle');
  }

  const departs = [
    { texte: 'Apprends-moi ', libelle: 'Apprends-moi…', remplir: true },
    { texte: 'Forge.', libelle: 'Forge' },
    { texte: "Où j'en suis ?", libelle: "Où j'en suis ?" },
    { texte: "Qu'est-ce que j'ai demain ?", libelle: 'Mon horaire de demain' },
    { texte: 'Quoi de neuf sur Moodle ?', libelle: 'Quoi de neuf sur Moodle ?' },
    { texte: 'Retiens que ', libelle: 'Retiens que…', remplir: true }
  ];

  onMount(() => {
    const fin = ecouter((e) => {
      if (e.type === 'afficher') afficher(e.cible);
      else if (e.type === 'qcm') {
        qcmEvt = { question: e.question, options: e.options.map((t, i) => ({ lettre: String.fromCharCode(65 + i), texte: t })), apres: messages.length };
        if (e.jeNeSaisPas) qcmEvt.options.push({ lettre: String.fromCharCode(65 + e.options.length), texte: 'je ne sais pas' });
      } else if (e.type === 'progression') progEvt = { etape: e.etape, total: e.total, nom: e.nom, apres: messages.length };
    });
    const dire = page.url.searchParams.get('dire');
    const piece = page.url.searchParams.get('piece');
    if (piece) {
      api<{ id: string; nom: string; genre: string }>(`/api/depot/${encodeURIComponent(piece)}`)
        .then((d) => composeur?.joindre({ id: d.id, nom: d.nom, genre: d.genre }))
        .catch(() => {});
    }
    if (dire || piece) {
      const u = new URL(page.url.href);
      u.searchParams.delete('dire');
      u.searchParams.delete('piece');
      replaceState(u, {});
    }
    if (dire) {
      if (!messages.length && !enCours && !piece) envoyer(dire, []);
      else composeur?.remplir(dire);
    }
    return () => {
      fin();
      source?.close();
    };
  });
</script>

<svelte:head><title>{data.conversation.titre} · Salle d'étude</title></svelte:head>

<div class="salle" class:avec-panneau={panneauOuvert && cibles.length}>
  <aside class="seances" class:ouverte={listeOuverte}>
    <button class="bouton principal plein" onclick={() => nouvelle()}><Icone nom="plus" taille={16} /> Nouvelle séance</button>
    <p class="muet petit-texte aide">Une séance = une session Hermes. Commence-en une nouvelle à chaque sujet : Merlin relit alors sa mémoire à jour.</p>
    <nav>
      {#each data.conversations as c (c.id)}
        <a href="/salle/{c.id}" class:actif={c.id === data.conversation.id} onclick={() => (listeOuverte = false)}>
          {#if c.epinglee}<Icone nom="epingle" taille={13} />{/if}
          <span class="t">{c.titre}</span>
          <span class="muet q">{dateRelative(c.maj)}</span>
        </a>
      {/each}
    </nav>
  </aside>

  <section class="chat">
    <header class="entete">
      <button class="bouton discret petit mobile" onclick={() => (listeOuverte = !listeOuverte)} aria-label="Séances"><Icone nom="liste" /></button>
      {#if renommer}
        <input class="champ titre-champ" bind:value={titre} onblur={enregistrerTitre} onkeydown={(e) => e.key === 'Enter' && enregistrerTitre()} />
      {:else}
        <button class="titre" onclick={() => (renommer = true)} title="Renommer">{data.conversation.titre}</button>
      {/if}
      <span class="espace"></span>
      <button class="bouton discret petit" class:on={data.conversation.epinglee} onclick={epingler} title="Épingler"><Icone nom="epingle" taille={16} /></button>
      <button class="bouton discret petit" onclick={supprimer} title="Effacer"><Icone nom="poubelle" taille={16} /></button>
      {#if cibles.length}
        <button class="bouton petit" class:on={panneauOuvert} onclick={() => (panneauOuvert = !panneauOuvert)} title="Panneau"><Icone nom="panneau" taille={16} /> {cibles.length}</button>
      {/if}
    </header>

    {#if position}
      <div class="progression" title="Progression de la leçon">
        <span class="mono">📍 {position.etape}/{position.total}</span>
        <div class="barre"><i style="width:{(Math.min(position.etape, position.total) / position.total) * 100}%"></i></div>
        <span class="nom">{position.nom}</span>
      </div>
    {/if}

    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
    <div class="fil" bind:this={fil} onscroll={surDefilement} onclick={clicFil} role="log" aria-live="polite">
      {#if !messages.length && !enCours}
        <div class="accueil">
          <img src="/favicon.svg" alt="" width="56" height="56" />
          <h2>Que veux-tu apprendre, jeune apprenti ?</h2>
          {#if data.dues}<p class="muet">{data.dues} notion{data.dues > 1 ? 's attendent' : ' attend'} la forge.</p>{/if}
          <div class="departs">
            {#each departs as d}
              <button class="bouton" onclick={() => (d.remplir ? composeur.remplir(d.texte) : envoyer(d.texte, []))}>{d.libelle}</button>
            {/each}
          </div>
          <p class="muet petit-texte">Astuce : le bouton <strong>Épreuve</strong> donne le format « réponse · confiance · pensée brute ». Ta pensée compte plus que ta réponse.</p>
        </div>
      {/if}
      {#each messages as m (m.id)}
        <Message {m} titres={data.titres} {existants} />
      {/each}
      {#if direct}
        <Message
          m={{ role: 'assistant', contenu: direct.contenu, outils: [], pieces: [], statut: 'ok', cree: '' }}
          titres={data.titres}
          {existants}
          enDirect
          outilsDirect={direct.outils}
          commentaires={direct.commentaires}
          reflechit={direct.reflechit}
        />
      {/if}
    </div>

    <div class="bas">
      {#if qcm}
        <div class="qcm">
          {#if qcmEvt?.question}<p class="q">{qcmEvt.question}</p>{/if}
          <div class="options">
            {#each qcm as o}
              <button class="option" class:on={lettre === o.lettre} onclick={() => { epreuve = true; lettre = o.lettre; composeur.focus(); }}>
                <strong>{o.lettre}</strong> <span>{o.texte}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
      <Composeur bind:this={composeur} {enCours} {qcm} bind:epreuve bind:lettre onenvoyer={envoyer} onstop={arreter} />
    </div>
  </section>

  {#if panneauOuvert && cibles.length}
    <div class="cote-panneau">
      <Panneau bind:cibles bind:actif={cibleActive} titres={data.titres} onfermer={() => (panneauOuvert = false)} />
    </div>
  {/if}
</div>

<style>
  .salle {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    height: 100dvh;
  }
  .salle.avec-panneau {
    grid-template-columns: 250px minmax(360px, 1fr) minmax(380px, 46%);
  }
  .seances {
    border-right: 1px solid var(--bord);
    padding: 0.8rem 0.6rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .plein {
    width: 100%;
    justify-content: center;
  }
  .aide {
    margin: 0 0.3rem;
    font-size: 0.75rem;
  }
  .seances nav {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .seances a {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.45rem 0.5rem;
    border-radius: 6px;
    text-decoration: none;
    color: var(--encre-2);
    font-size: 0.88rem;
  }
  .seances a:hover {
    background: var(--surface);
  }
  .seances a.actif {
    background: var(--surface);
    color: var(--encre);
    box-shadow: var(--ombre);
  }
  .seances .t {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .seances .q {
    font-size: 0.72rem;
    white-space: nowrap;
  }
  .chat {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }
  .entete {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.55rem 1rem;
    border-bottom: 1px solid var(--bord);
  }
  .titre {
    border: none;
    background: none;
    font-family: var(--police-titre);
    font-size: 1.1rem;
    font-weight: 600;
    cursor: text;
    padding: 0.2rem 0.3rem;
    border-radius: 5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .titre:hover {
    background: var(--fond-2);
  }
  .titre-champ {
    max-width: 420px;
  }
  .entete .on {
    background: var(--accent-doux);
    color: var(--accent-encre);
  }
  .mobile {
    display: none;
  }
  .progression {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.4rem 1rem;
    border-bottom: 1px solid var(--bord);
    font-size: 0.85rem;
    background: var(--surface-2);
  }
  .progression .barre {
    flex: 0 0 160px;
    height: 6px;
    background: var(--fond-2);
    border-radius: 3px;
    overflow: hidden;
  }
  .progression .barre i {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.4s;
  }
  .progression .nom {
    color: var(--encre-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fil {
    flex: 1;
    overflow-y: auto;
    padding: 1.2rem 1rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }
  .accueil {
    margin: auto;
    max-width: 560px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
  }
  .accueil h2 {
    margin: 0.6rem 0 0;
    font-size: 1.4rem;
  }
  .departs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    justify-content: center;
    margin: 0.8rem 0;
  }
  .bas {
    padding: 0.5rem 1rem calc(0.8rem + env(safe-area-inset-bottom));
    max-width: 800px;
    width: 100%;
    margin: 0 auto;
  }
  .qcm {
    margin-bottom: 0.5rem;
  }
  .qcm .q {
    margin: 0 0 0.35rem;
    font-weight: 600;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 0.3rem;
  }
  .option {
    display: flex;
    gap: 0.5rem;
    align-items: baseline;
    text-align: left;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--bord-fort);
    border-radius: 9px;
    background: var(--surface);
    cursor: pointer;
    font-size: 0.9rem;
  }
  .option:hover {
    border-color: var(--accent);
  }
  .option.on {
    background: var(--accent-doux);
    border-color: var(--accent);
  }
  .option strong {
    color: var(--accent-encre);
  }
  .cote-panneau {
    min-height: 0;
    min-width: 0;
  }
  @media (max-width: 1700px) {
    .salle.avec-panneau {
      grid-template-columns: minmax(0, 1fr) minmax(360px, 50%);
    }
    .salle.avec-panneau .seances {
      display: none;
    }
    .salle.avec-panneau .mobile {
      display: inline-flex;
    }
  }
  @media (max-width: 860px) {
    .salle,
    .salle.avec-panneau {
      grid-template-columns: 1fr;
      height: calc(100dvh - 60px - env(safe-area-inset-bottom));
    }
    .mobile {
      display: inline-flex;
    }
    .seances {
      display: none;
      position: fixed;
      inset: 0 20% 0 0;
      z-index: 30;
      background: var(--fond-2);
      box-shadow: var(--ombre-forte);
    }
    .seances.ouverte,
    .salle.avec-panneau .seances.ouverte {
      display: flex;
    }
    .cote-panneau {
      position: fixed;
      inset: 0 0 calc(60px + env(safe-area-inset-bottom)) 0;
      z-index: 35;
    }
    .fil {
      padding: 1rem 0.7rem;
    }
    .bas {
      padding: 0.4rem 0.6rem 0.6rem;
    }
  }
</style>
