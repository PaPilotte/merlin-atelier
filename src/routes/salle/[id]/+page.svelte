<script lang="ts">
  import { goto, refreshAll, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, tick } from 'svelte';
  import Message from '#lib/components/Message.svelte';
  import Composeur from '#lib/components/Composeur.svelte';
  import Panneau from '#lib/components/Panneau.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import { ecouter, toast } from '#lib/client/direct.svelte.ts';
  import { calqueOuvert, fermerCalque, glisserPourFermer, ouvrirCalque } from '#lib/client/gestes.ts';
  import { lirePosition, lireQcm, rendreLigne } from '#lib/markdown.ts';
  import type { Cible, MessageChat } from '#lib/shared/types.ts';

  let { data } = $props();

  let messages = $state<MessageChat[]>([]);
  let enCours = $state(false);
  type Direct = { contenu: string; outils: { id: string; nom: string; resume: string; fini: boolean }[]; commentaires: string[]; reflechit: boolean };
  let direct = $state<Direct | null>(null);
  let cibles = $state<Cible[]>([]);
  let cibleActive = $state(0);
  let panneauOuvert = $state(false);
  // Tiroir des séances (quand la colonne est masquée) : un calque, refermé par le geste « retour ».
  const listeOuverte = $derived(calqueOuvert('seances'));
  let mobile = $state(false);
  let large = $state(false); // assez large pour la colonne des séances ET le panneau
  // Colonne des séances réduite (mémorisé dans ce navigateur)
  let seancesReduites = $state(false);
  function reduireSeances(v: boolean) {
    seancesReduites = v;
    try {
      localStorage.setItem('atelier-seances-reduites', v ? '1' : '');
    } catch {
      /* stockage indisponible */
    }
  }
  // Recherche dans les séances (titres et contenu des messages)
  let recherche = $state('');
  let trouvees = $state<(typeof data.conversations[number] & { extrait?: string | null })[] | null>(null);
  let minuteur: ReturnType<typeof setTimeout>;
  $effect(() => {
    const q = recherche.trim();
    clearTimeout(minuteur);
    if (!q) return void (trouvees = null);
    minuteur = setTimeout(async () => {
      const r = await api<typeof trouvees>(`/api/salle?q=${encodeURIComponent(q)}`).catch(() => null);
      if (recherche.trim() === q) trouvees = r;
    }, 180);
  });
  const listeSeances = $derived(trouvees ?? data.conversations);
  let feuillePanneau = $state<HTMLElement>();
  let tiroir = $state<HTMLElement>();
  let enBas = $state(true);
  let qcmEvt = $state<{ question: string; options: { lettre: string; texte: string }[]; confiance: boolean; apres: number } | null>(null);
  let progEvt = $state<{ etape: number; total: number; nom: string; apres: number } | null>(null);
  let epreuve = $state(false);
  let lettre = $state('');
  let composeur = $state() as Composeur;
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
  // Merlin peut poser un QCM sans barre de confiance (outil qcm, confiance: false).
  const sansConfiance = $derived(!!qcm && !!qcmEvt && qcmEvt.apres >= messages.length - 1 && !qcmEvt.confiance);
  $effect(() => {
    if (qcm) epreuve = true;
  });
  // Quand Merlin finit par une question (épreuve, prédiction, sondage), le champ de pensée
  // s'ouvre avec la confiance : c'est elle qui lui montre le bord de ta compréhension.
  const estQuestion = (md: string) =>
    md
      .replace(/```[\s\S]*?```/g, '')
      .trim()
      .split('\n')
      .filter((l) => l.trim())
      .slice(-2)
      .some((l) => l.includes('?'));
  let dernierAuto = 0;
  $effect(() => {
    const d = messages.at(-1);
    if (enCours || d?.role !== 'assistant' || d.id === dernierAuto) return;
    dernierAuto = d.id;
    if (estQuestion(d.contenu)) epreuve = true;
  });

  // Sur téléphone, c'est la PAGE qui défile (Safari peut alors replier ses barres et le clavier
  // se comporte normalement) ; sur ordinateur, la colonne du fil.
  const defileur = (): HTMLElement | null => (mobile ? (document.scrollingElement as HTMLElement) : fil);
  function defiler(forcer = false) {
    const el = defileur();
    if (el && (forcer || collerEnBas)) el.scrollTop = el.scrollHeight;
  }
  // Remonter dans la conversation replie la zone de saisie et le QCM : lecture sans encombrement.
  let replie = $state(false);
  let saisieActive = false;
  function surDefilement() {
    const el = defileur();
    if (!el) return;
    const reste = el.scrollHeight - el.scrollTop - el.clientHeight;
    collerEnBas = reste < 80;
    enBas = collerEnBas;
    if (reste < 120) replie = false;
    else if (reste > 260 && !saisieActive) replie = true;
  }
  async function allerEnBas() {
    collerEnBas = enBas = true;
    replie = false;
    await tick(); // la zone de saisie réapparaît d'abord : la hauteur de la page change
    const el = defileur();
    el?.scrollTo({ top: el.scrollHeight, behavior: replie ? 'auto' : 'smooth' });
  }

  // Sur téléphone, le panneau est une feuille par-dessus le chat : le geste « retour » la referme.
  function ouvrirPanneau() {
    panneauOuvert = true;
    if (mobile) ouvrirCalque('panneau');
  }
  function fermerPanneau() {
    if (mobile && calqueOuvert('panneau')) fermerCalque('panneau');
    else panneauOuvert = false;
  }
  let calquePrecedent: string | undefined;
  $effect(() => {
    const c = page.state.calque;
    if (calquePrecedent === 'panneau' && c !== 'panneau' && mobile) panneauOuvert = false;
    calquePrecedent = c;
  });
  // Bouton « séances » de l'en-tête : redéplie la colonne si elle a la place, sinon ouvre le tiroir.
  function basculerListe() {
    if (listeOuverte) return fermerCalque('seances');
    if (seancesReduites && !mobile && (large || !(panneauOuvert && cibles.length))) return reduireSeances(false);
    ouvrirCalque('seances');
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
          refreshAll();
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
    if (!panneauOuvert) ouvrirPanneau();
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
    await goto(`/salle/${r.id}${dire ? `?dire=${encodeURIComponent(dire)}` : ''}`, { replace: listeOuverte });
  }
  async function enregistrerTitre() {
    renommer = false;
    if (titre.trim() && titre !== data.conversation.titre) {
      await api(`/api/salle/${data.conversation.id}`, { method: 'PATCH', json: { titre } });
      refreshAll();
    }
  }
  async function epingler() {
    await api(`/api/salle/${data.conversation.id}`, { method: 'PATCH', json: { epinglee: !data.conversation.epinglee } });
    refreshAll();
  }
  async function supprimer() {
    if (!confirm('Effacer définitivement cette séance, ici ET dans l’historique de Merlin (Hermes) ?')) return;
    try {
      const r = await api<{ hermes: boolean }>(`/api/salle/${data.conversation.id}`, { method: 'DELETE' });
      if (!r.hermes && messages.length)
        toast('Séance effacée de l’Atelier', 'Elle date d’avant la v0.3 : l’Atelier ne connaissait pas sa session Hermes. Demande à Merlin de l’effacer (hermes sessions).', 'rappel');
      goto('/salle');
    } catch (e) {
      toast('Effacement impossible', (e as Error).message, 'alerte');
    }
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
    try {
      seancesReduites = !!localStorage.getItem('atelier-seances-reduites');
    } catch {
      /* stockage indisponible */
    }
    const mq = matchMedia('(max-width: 860px)');
    const mqLarge = matchMedia('(min-width: 1701px)');
    const majMobile = () => {
      mobile = mq.matches;
      large = mqLarge.matches;
    };
    mqLarge.addEventListener('change', majMobile);
    const surPage = () => mobile && surDefilement();
    window.addEventListener('scroll', surPage, { passive: true });
    majMobile();
    mq.addEventListener('change', majMobile);
    const fin = ecouter((e) => {
      if (e.type === 'afficher') afficher(e.cible);
      else if (e.type === 'qcm') {
        qcmEvt = { question: e.question, options: e.options.map((t, i) => ({ lettre: String.fromCharCode(65 + i), texte: t })), confiance: e.confiance !== false, apres: messages.length };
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
      mq.removeEventListener('change', majMobile);
      mqLarge.removeEventListener('change', majMobile);
      window.removeEventListener('scroll', surPage);
      source?.close();
    };
  });
</script>


<svelte:head><title>{data.conversation.titre} · Salle d'étude</title></svelte:head>

<div class="salle" class:avec-panneau={panneauOuvert && cibles.length} class:seances-reduites={seancesReduites}>
  {#if listeOuverte}<div class="voile voile-seances" role="presentation" onclick={() => fermerCalque('seances')}></div>{/if}
  <aside
    class="seances"
    class:ouverte={listeOuverte}
    bind:this={tiroir}
    use:glisserPourFermer={{ sens: 'gauche', fermer: () => fermerCalque('seances'), actif: () => listeOuverte }}
  >
    <div class="tete-seances">
      <h2>Séances</h2>
      {#if listeOuverte}<button class="bouton discret petit" onclick={() => fermerCalque('seances')} aria-label="Fermer la liste"><Icone nom="fermer" taille={18} /></button>
      {:else}<button class="bouton discret petit" onclick={() => reduireSeances(true)} title="Réduire la colonne" aria-label="Réduire la colonne des séances"><Icone nom="replier" taille={18} /></button>{/if}
    </div>
    <button class="bouton principal plein" onclick={() => nouvelle()}><Icone nom="plus" taille={16} /> Nouvelle séance</button>
    <p class="muet petit-texte aide">Une séance = une session Hermes. Commence-en une nouvelle à chaque sujet : Merlin relit alors sa mémoire à jour.</p>
    <input
      class="champ cherche-seance"
      type="search"
      placeholder="Chercher une séance…"
      aria-label="Chercher une séance (titre ou contenu)"
      bind:value={recherche}
      onkeydown={(e) => e.key === 'Escape' && (recherche = '')}
      enterkeyhint="search"
    />
    <nav>
      {#each listeSeances as c (c.id)}
        <a href="/salle/{c.id}" class:actif={c.id === data.conversation.id} data-sveltekit-replacestate={listeOuverte ? 'true' : 'false'} draggable="false">
          <span class="ligne-t">
            {#if c.epinglee}<Icone nom="epingle" taille={13} />{/if}
            <span class="t">{c.titre}</span>
            <span class="muet q">{dateRelative(c.maj)}</span>
          </span>
          {#if 'extrait' in c && typeof c.extrait === 'string'}<span class="extrait">…{c.extrait.replace(/\s+/g, ' ')}…</span>{/if}
        </a>
      {:else}
        {#if trouvees}<p class="muet petit-texte aucun">Aucune séance ne contient « {recherche.trim()} ».</p>{/if}
      {/each}
    </nav>
  </aside>

  <section class="chat">
    <div class="tete">
    <header class="entete">
      <button class="bouton discret petit mobile" onclick={basculerListe} aria-label="Séances" aria-expanded={listeOuverte}><Icone nom="liste" taille={20} /></button>
      {#if renommer}
        <!-- svelte-ignore a11y_autofocus -->
        <input class="champ titre-champ" bind:value={titre} onblur={enregistrerTitre} onkeydown={(e) => e.key === 'Enter' && enregistrerTitre()} autofocus enterkeyhint="done" />
      {:else}
        <button class="titre" onclick={() => (renommer = true)} title="Renommer">{data.conversation.titre}</button>
      {/if}
      <span class="espace"></span>
      <button class="bouton discret petit" class:on={data.conversation.epinglee} onclick={epingler} title="Épingler" aria-label="Épingler"><Icone nom="epingle" taille={17} /></button>
      <button class="bouton discret petit" onclick={supprimer} title="Effacer" aria-label="Effacer la séance"><Icone nom="poubelle" taille={17} /></button>
      {#if cibles.length}
        <button class="bouton petit" class:on={panneauOuvert} onclick={() => (panneauOuvert ? fermerPanneau() : ouvrirPanneau())} title="Ce que Merlin montre" aria-label="Panneau ({cibles.length})"><Icone nom="panneau" taille={16} /> {cibles.length}</button>
      {/if}
    </header>

    {#if position}
      <div class="progression" title="Progression de la leçon">
        <span class="etape mono">{position.etape}/{position.total}</span>
        <div class="barre"><i style="width:{(Math.min(position.etape, position.total) / position.total) * 100}%"></i></div>
        <span class="nom">{position.nom}</span>
      </div>
    {/if}
    </div>

    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
    <div class="fil" bind:this={fil} onscroll={surDefilement} onclick={clicFil} role="log" aria-live="polite">
      {#if !messages.length && !enCours}
        <div class="accueil">
          <svg class="chandelle" viewBox="0 0 80 120" aria-hidden="true">
            <defs>
              <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="var(--accent)" stop-opacity="0.45" /><stop offset="1" stop-color="var(--accent)" stop-opacity="0" /></radialGradient>
              <linearGradient id="cire" x1="0" x2="1"><stop offset="0" stop-color="#d9c9a3" /><stop offset="0.6" stop-color="#f1e6c8" /><stop offset="1" stop-color="#bfae86" /></linearGradient>
            </defs>
            <circle class="halo" cx="40" cy="30" r="34" fill="url(#halo)" />
            <path class="flamme" d="M40 12c5 8 8 12 8 18a8 8 0 0 1-16 0c0-6 3-10 8-18z" fill="#f2b84b" />
            <path class="flamme coeur" d="M40 22c2.4 4 4 6 4 9a4 4 0 0 1-8 0c0-3 1.6-5 4-9z" fill="#fff1c8" />
            <path d="M40 38v6" stroke="#3a2a18" stroke-width="1.6" />
            <path d="M29 46c0-2 5-3 11-3s11 1 11 3v56H29z" fill="url(#cire)" />
            <path d="M46 46c2 4 2 9 0 12" fill="none" stroke="#fff6dd" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round" />
            <path d="M18 104h44l-4 8H22z" fill="#6b4f2c" /><ellipse cx="40" cy="104" rx="22" ry="3.5" fill="#8a6a3c" />
          </svg>
          <h2>Que veux-tu apprendre, jeune apprenti ?</h2>
          {#if data.dues}<p class="muet">{data.dues} notion{data.dues > 1 ? 's attendent' : ' attend'} la forge.</p>{/if}
          <div class="departs">
            {#each departs as d}
              <button class="bouton" onclick={() => (d.remplir ? composeur.remplir(d.texte) : envoyer(d.texte, []))}>{d.libelle}</button>
            {/each}
          </div>
          <p class="muet petit-texte astuce">Le bouton <strong>Épreuve</strong> donne le format « réponse · confiance · pensée brute ». Ta pensée compte plus que ta réponse.</p>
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

    <div class="bas" class:replie onfocusin={() => ((saisieActive = true), (replie = false))} onfocusout={() => (saisieActive = false)}>
      {#if replie}
        <button class="reprendre" onclick={allerEnBas}>
          <Icone nom="crayon" taille={15} />
          {qcm ? 'Répondre au QCM' : composeur?.brouillon() ? 'Reprendre ton brouillon' : 'Répondre'}
          <span aria-hidden="true">↓</span>
        </button>
      {:else if !enBas && messages.length}
        <button class="vers-bas" onclick={allerEnBas} aria-label="Aller au dernier message">↓</button>
      {/if}
      {#if qcm}
        <div class="qcm">
          {#if qcmEvt?.question}<p class="q">{qcmEvt.question}</p>{/if}
          <div class="options" role="radiogroup" aria-label="Choix de réponse">
            {#each qcm as o}
              <button class="option" role="radio" aria-checked={lettre === o.lettre} class:on={lettre === o.lettre} onclick={() => { epreuve = true; lettre = lettre === o.lettre ? '' : o.lettre; if (!mobile) composeur.focus(); }}>
                <strong>{o.lettre}</strong> <span>{@html rendreLigne(o.texte)}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
      <Composeur bind:this={composeur} {enCours} {qcm} confiance={!sansConfiance} bind:epreuve bind:lettre onenvoyer={envoyer} onstop={arreter} />
    </div>
  </section>

  {#if panneauOuvert && cibles.length}
    {#if mobile}<div class="voile voile-panneau" role="presentation" onclick={fermerPanneau}></div>{/if}
    <div class="cote-panneau" bind:this={feuillePanneau}>
      <span
        class="poignee"
        aria-hidden="true"
        use:glisserPourFermer={{ sens: 'bas', fermer: fermerPanneau, feuille: () => feuillePanneau, actif: () => mobile }}
      ></span>
      <Panneau bind:cibles bind:actif={cibleActive} titres={data.titres} onfermer={fermerPanneau} />
    </div>
  {/if}
</div>

<style>
  .salle {
    display: grid;
    grid-template-columns: 260px minmax(0, 1fr);
    height: 100dvh;
  }
  .salle.avec-panneau {
    grid-template-columns: 260px minmax(360px, 1fr) minmax(380px, 46%);
  }

  /* ─── Liste des séances ─── */
  .seances {
    border-right: 1px solid var(--bord);
    padding: 0.9rem 0.7rem;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    background: color-mix(in srgb, var(--fond-2) 55%, transparent);
    touch-action: pan-y;
  }
  .tete-seances {
    display: flex;
    align-items: center;
    padding: 0 0.3rem;
  }
  .tete-seances h2 {
    flex: 1;
    margin: 0;
    font-size: 1.25rem;
  }
  .plein {
    width: 100%;
    justify-content: center;
  }
  .aide {
    margin: 0 0.3rem 0.3rem;
    font-size: 0.8rem;
    font-style: italic;
  }
  .seances nav {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .seances a {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.5rem 0.55rem;
    border-radius: 6px;
    text-decoration: none;
    color: var(--encre-2);
    font-size: 0.95rem;
  }
  .seances a:hover {
    background: color-mix(in srgb, var(--encre) 6%, transparent);
  }
  .seances a.actif {
    background: color-mix(in srgb, var(--accent) 13%, transparent);
    color: var(--encre);
  }
  .seances a.actif :global(svg) {
    color: var(--accent);
  }
  .ligne-t {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .extrait {
    font-size: 0.8rem;
    font-style: italic;
    color: var(--encre-3);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .cherche-seance {
    padding: 0.4em 0.65em;
    font-size: 0.92rem;
  }
  .aucun {
    margin: 0.5rem 0.4rem;
    font-style: italic;
  }
  /* Colonne des séances réduite : le bouton de l'en-tête la redéplie */
  .salle.seances-reduites {
    grid-template-columns: minmax(0, 1fr);
  }
  .salle.seances-reduites.avec-panneau {
    grid-template-columns: minmax(360px, 1fr) minmax(380px, 46%);
  }
  .salle.seances-reduites .seances:not(.ouverte) {
    display: none;
  }
  .salle.seances-reduites .mobile {
    display: inline-flex;
  }
  .seances .t {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .seances .q {
    font-size: 0.75rem;
    white-space: nowrap;
  }

  /* ─── Chat ─── */
  .chat {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }
  .entete {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.5rem 1rem;
    border-bottom: 1px solid var(--bord);
    background: var(--fond);
    min-height: 3.2rem;
  }
  .titre {
    border: none;
    background: none;
    font-family: var(--police-titre);
    font-size: 1.3rem;
    cursor: text;
    padding: 0.15rem 0.35rem;
    border-radius: 5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .titre:hover {
    background: color-mix(in srgb, var(--encre) 6%, transparent);
  }
  .titre-champ {
    max-width: 420px;
    flex: 1;
  }
  .entete .on {
    background: var(--accent-doux);
    color: var(--accent-encre);
    border-color: var(--accent);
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
    font-size: 0.88rem;
    background: color-mix(in srgb, var(--surface-2) 70%, transparent);
  }
  .etape {
    color: var(--accent-encre);
    font-weight: 600;
    white-space: nowrap;
  }
  .progression .barre {
    flex: 0 0 160px;
    height: 5px;
    background: var(--fond-2);
    border-radius: 3px;
    overflow: hidden;
  }
  .progression .barre i {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, var(--or), var(--accent));
    box-shadow: 0 0 8px var(--accent);
    transition: width 0.4s;
  }
  .progression .nom {
    color: var(--encre-2);
    font-style: italic;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .fil {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    padding: 1.4rem 1rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 1.3rem;
  }

  /* ─── Accueil d'une séance vide ─── */
  .accueil {
    margin: auto;
    max-width: 560px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    padding: 1rem 0;
  }
  .chandelle {
    width: 74px;
    height: 111px;
    overflow: visible;
  }
  .halo {
    transform-origin: 40px 30px;
    animation: halo 3.2s ease-in-out infinite alternate;
  }
  .flamme {
    transform-origin: 40px 40px;
    animation: flamme 1.6s ease-in-out infinite alternate;
  }
  .flamme.coeur {
    animation-duration: 1.1s;
  }
  @keyframes flamme {
    0% { transform: scale(1, 1) skewX(0deg); }
    30% { transform: scale(0.96, 1.05) skewX(2deg); }
    60% { transform: scale(1.03, 0.97) skewX(-2deg); }
    100% { transform: scale(0.98, 1.03) skewX(1deg); }
  }
  @keyframes halo {
    0% { opacity: 0.75; transform: scale(0.95); }
    100% { opacity: 1; transform: scale(1.05); }
  }
  .accueil h2 {
    margin: 0.5rem 0 0;
    font-size: 1.7rem;
    text-wrap: balance;
  }
  .accueil p {
    margin: 0;
  }
  .departs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    justify-content: center;
    margin: 1rem 0 0.8rem;
  }
  .departs .bouton {
    border-radius: 999px;
    background: color-mix(in srgb, var(--surface) 80%, transparent);
  }
  .astuce {
    font-style: italic;
    max-width: 30rem;
    text-wrap: balance;
  }

  /* ─── Bas : QCM et composeur ─── */
  .bas {
    position: relative;
    padding: 0.5rem 1rem calc(0.8rem + env(safe-area-inset-bottom));
    max-width: 820px;
    width: 100%;
    margin: 0 auto;
  }
  /* En lisant plus haut : saisie et QCM repliés en une pastille */
  .bas.replie {
    padding-top: 0.3rem;
    padding-bottom: calc(0.4rem + env(safe-area-inset-bottom));
  }
  .bas.replie .qcm,
  .bas.replie :global(.composeur) {
    display: none;
  }
  .reprendre {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 auto;
    padding: 0.5rem 1.1rem;
    min-height: 2.6rem;
    border: 1px solid var(--bord-fort);
    border-radius: 999px;
    background: var(--surface);
    color: var(--encre-2);
    box-shadow: var(--ombre);
    cursor: pointer;
    font-size: 0.95rem;
    animation: apparait 0.15s ease-out;
  }
  .reprendre :global(svg) {
    color: var(--accent);
  }
  .vers-bas {
    position: absolute;
    top: -3rem;
    left: 50%;
    transform: translateX(-50%);
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    border: 1px solid var(--bord-fort);
    background: var(--surface);
    color: var(--encre-2);
    box-shadow: var(--ombre);
    font-size: 1.1rem;
    cursor: pointer;
    animation: apparait 0.2s;
    z-index: 2;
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
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 0.35rem;
  }
  .option {
    display: flex;
    gap: 0.55rem;
    align-items: baseline;
    text-align: left;
    padding: 0.4rem 0.7rem;
    border: 1px solid var(--bord-fort);
    border-radius: 10px;
    background: var(--surface);
    cursor: pointer;
    font-size: 0.95rem;
    line-height: 1.3;
  }
  .option:hover {
    border-color: var(--accent);
  }
  .option.on {
    background: var(--accent-doux);
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent) inset;
  }
  .option strong {
    font-family: var(--police-titre);
    font-weight: 400;
    font-size: 1.15rem;
    color: var(--accent-encre);
  }
  .cote-panneau {
    min-height: 0;
    min-width: 0;
  }
  .cote-panneau .poignee {
    display: none;
  }

  /* ─── Colonne des séances en tiroir (quand elle n'a pas la place) ─── */
  .seances.ouverte {
    display: flex !important;
    position: fixed;
    z-index: 36;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(330px, 86vw);
    padding-top: calc(0.9rem + env(safe-area-inset-top));
    padding-bottom: calc(0.9rem + env(safe-area-inset-bottom));
    background: var(--fond-2);
    border-right: 1px solid var(--bord-fort);
    box-shadow: var(--ombre-forte);
    animation: glisse-gauche 0.22s ease-out;
  }
  .voile-seances {
    z-index: 35;
  }

  @media (max-width: 1700px) {
    .salle.avec-panneau,
    .salle.seances-reduites.avec-panneau {
      grid-template-columns: minmax(0, 1fr) minmax(360px, 50%);
    }
    .salle.avec-panneau .seances:not(.ouverte) {
      display: none;
    }
    .salle.avec-panneau .mobile {
      display: inline-flex;
    }
  }

  /* ─── Téléphone ─── */
  @media (max-width: 860px) {
    .salle,
    .salle.avec-panneau,
    .salle.seances-reduites.avec-panneau {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
      min-height: calc(100dvh - var(--bas-mobile));
    }
    /* La page défile : en-tête collé en haut, saisie collée en bas, toute la surface pour la conversation */
    .chat {
      min-height: inherit;
    }
    .tete {
      position: sticky;
      top: 0;
      z-index: 5;
      background: var(--fond);
    }
    .fil {
      overflow: visible;
      flex: 1 0 auto;
    }
    .bas {
      position: sticky;
      bottom: var(--bas-mobile);
      z-index: 4;
      background: linear-gradient(to top, var(--fond) 75%, color-mix(in srgb, var(--fond) 0%, transparent));
    }
    .mobile {
      display: inline-flex;
    }
    .seances:not(.ouverte) {
      display: none;
    }
    .seances.ouverte {
      bottom: var(--bas-mobile);
      padding-bottom: 0.9rem;
    }
    .entete {
      padding: 0.3rem 0.4rem 0.3rem 0.3rem;
      gap: 0.1rem;
      min-height: 3rem;
    }
    .titre {
      font-size: 1.18rem;
      flex: 1;
      text-align: left;
    }
    .progression {
      padding: 0.3rem 0.8rem;
      gap: 0.5rem;
      font-size: 0.82rem;
    }
    .progression .barre {
      flex-basis: 64px;
    }
    .fil {
      padding: 1rem 0.8rem 0.8rem;
      gap: 1.1rem;
    }
    .accueil h2 {
      font-size: 1.45rem;
    }
    .bas {
      padding: 0.35rem 0.5rem 0.5rem;
    }
    :global(:root[data-saisie]) .bas {
      padding-bottom: calc(0.5rem + env(safe-area-inset-bottom));
    }
    /* QCM : une rangée qui défile, pour ne pas écraser la conversation */
    .options {
      display: flex;
      overflow-x: auto;
      scrollbar-width: none;
      overscroll-behavior-x: contain;
      scroll-snap-type: x proximity;
      margin: 0 -0.5rem;
      padding: 0 0.5rem 0.1rem;
    }
    .options::-webkit-scrollbar {
      display: none;
    }
    .option {
      flex: 0 0 auto;
      max-width: 72vw;
      min-height: 2.6rem;
      align-items: center;
      scroll-snap-align: start;
    }
    .option span {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .qcm .q {
      font-size: 0.92rem;
    }
    /* Le panneau devient une feuille qui monte du bas ; on la referme en la glissant vers le bas. */
    .cote-panneau {
      position: fixed;
      z-index: 37;
      left: 0;
      right: 0;
      bottom: var(--bas-mobile);
      top: calc(env(safe-area-inset-top) + 2.2rem);
      display: flex;
      flex-direction: column;
      background: var(--surface);
      border-radius: 18px 18px 0 0;
      border-top: 1px solid var(--bord-fort);
      box-shadow: var(--ombre-forte);
      overflow: hidden;
      animation: monte 0.25s ease-out;
    }
    .cote-panneau .poignee {
      display: block;
      flex-shrink: 0;
    }
    .cote-panneau :global(.panneau) {
      flex: 1;
      border-left: none;
    }
    .voile-panneau {
      z-index: 36;
    }
  }
</style>
