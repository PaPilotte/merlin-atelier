<script lang="ts">
  import { goto, refreshAll, replaceState } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, tick } from 'svelte';
  import Message from '#lib/components/Message.svelte';
  import Composeur from '#lib/components/Composeur.svelte';
  import Panneau from '#lib/components/Panneau.svelte';
  import Commandes from '#lib/components/Commandes.svelte';
  import Icone from '#lib/components/Icone.svelte';
  import { api, dateRelative } from '#lib/client/api.ts';
  import { ecouter, toast } from '#lib/client/direct.svelte.ts';
  import { calqueOuvert, fermerCalque, glisserPourFermer, ouvrirCalque } from '#lib/client/gestes.ts';
  import { lirePosition, lireQcm, rendreLigne } from '#lib/markdown.ts';
  import type { Cible, Etape, ExtrasMessage, MessageChat, QcmChat } from '#lib/shared/types.ts';
  import { apercuVoix, creerConversation, type EtatConversation } from '#lib/client/conversation.ts';
  import { lecteur } from '#lib/client/lecture.svelte.ts';

  let { data } = $props();

  let messages = $state<MessageChat[]>([]);
  let enCours = $state(false);
  type Direct = {
    contenu: string;
    outils: { id: string; nom: string; resume: string; fini: boolean }[];
    commentaires: string[];
    reflechit: boolean;
    extras: ExtrasMessage;
  };
  let direct = $state<Direct | null>(null);
  let cibles = $state<Cible[]>([]);
  let cibleActive = $state(0);
  let panneauOuvert = $state(false);
  /** quelque chose de neuf a été montré pendant que le panneau était fermé (téléphone) */
  let nouveauMontre = $state(false);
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
  // Largeur du panneau sur ordinateur (poignée à glisser), en % de la zone de travail
  let largeurPanneau = $state(46);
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
  let tiroir = $state<HTMLElement>();
  let enBas = $state(true);
  /** QCM ou progression reçus hors d'un tour de l'Atelier (Merlin ailleurs) : repli */
  let qcmEvt = $state<(QcmChat & { apres: number }) | null>(null);
  let progEvt = $state<{ etape: number; total: number; nom: string; apres: number } | null>(null);
  let epreuve = $state(false);
  let lettre = $state('');
  let composeur = $state() as Composeur;
  // Menu des commandes (« / ») : null = fermé, sinon le filtre tapé après « / »
  let menuCmd = $state<string | null>(null);
  let menuParBouton = $state(false);
  let commandes = $state<Commandes>();
  // Une demande de Merlin (approbation, question) attend la réponse de Pat
  const enAttente = $derived(
    (direct?.extras.deroule ?? []).filter(
      (e): e is Extract<Etape, { genre: 'approbation' | 'question' }> => (e.genre === 'approbation' || e.genre === 'question') && e.etat === 'attente'
    )
  );

  async function repondre(id: string, reponse: string) {
    try {
      await api(`/api/salle/${data.conversation.id}/repondre`, { method: 'POST', json: { id, reponse } });
    } catch (e) {
      toast('Réponse non transmise', (e as Error).message, 'alerte');
    }
  }
  async function orienter(texte: string): Promise<boolean> {
    try {
      await api(`/api/salle/${data.conversation.id}/orienter`, { method: 'POST', json: { texte } });
      toast('Consigne glissée', 'Merlin la lira au prochain pas.');
      return true;
    } catch (e) {
      toast('Consigne non transmise', (e as Error).message, 'alerte');
      return false;
    }
  }
  function voirDemande() {
    document.querySelector('.fil .demande')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  /** /save : la séance en Markdown */
  function exporter() {
    const lignes = [`# ${data.conversation.titre}`, ''];
    for (const m of messages) {
      lignes.push(`## ${m.role === 'user' ? 'Moi' : 'Merlin'} · ${new Date(m.cree).toLocaleString('fr-CA')}`, '', m.contenu, '');
      if (m.extras?.qcm) lignes.push(...m.extras.qcm.options.map((o) => `- ${o.lettre}. ${o.texte}`), '');
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lignes.join('\n')], { type: 'text/markdown' }));
    a.download = `${data.conversation.titre.replace(/[^\p{L}\p{N} -]+/gu, '').slice(0, 60) || 'seance'}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function actionCommande(action: string, arg?: string) {
    if (composeur?.brouillon() && /^\//.test((document.querySelector('.composeur textarea') as HTMLTextAreaElement | null)?.value ?? '')) composeur.vider();
    menuCmd = null;
    switch (action) {
      case 'nouvelle':
        return goto('/salle?nouvelle=1');
      case 'reessayer': {
        const dernier = [...messages].reverse().find((m) => m.role === 'user');
        if (dernier) await envoyer(dernier.contenu, dernier.pieces.map((p) => p.id));
        else toast('/retry', 'Rien à réessayer dans cette séance.');
        return;
      }
      case 'exporter':
        return exporter();
      case 'arreter':
        return arreter();
      case 'orienter':
        await orienter(arg ?? '');
        return;
      case 'approuver': {
        const d = enAttente.find((e) => e.genre === 'approbation');
        if (d) await repondre(d.id, arg ?? 'once');
        return;
      }
      case 'message':
        await envoyer(arg ?? '', []);
        return;
      case 'remplir':
        return composeur?.remplir(arg ?? '');
      case 'aller':
        return goto(arg?.startsWith('/') ? arg : `/salle/${arg}`);
      case 'actualiser':
        return refreshAll();
    }
  }

  // ─── Conversation vocale ─────────────────────────────────────────────
  let etatConv = $state<EtatConversation>('arret');
  let niveauConv = $state(0);
  let tourVocal = false; // la réponse en cours doit être lue à voix haute
  let dejaDit = 0; // caractères déjà passés à la voix (le flux peut être rejoué à la reconnexion)
  let recu = 0;
  let verrouEcran: { release: () => Promise<void> } | null = null;
  const conv = creerConversation({
    get voixServeur() {
      return data.voixServeur;
    },
    voix: () => data.voix,
    surEtat: (e) => (etatConv = e),
    surNiveau: (n) => (niveauConv = n),
    surEnonce: (texte) => envoyer(texte, [], true),
    surErreur: (m) => toast('Conversation', m, 'alerte')
  });
  const convActive = $derived(etatConv !== 'arret');
  const LIBELLES: Record<EtatConversation, [string, string]> = {
    arret: ['', ''],
    ecoute: ['Je t’écoute', 'Parle quand tu veux : Merlin répond quand tu fais une pause.'],
    entend: ['Je t’entends…', 'Fais une petite pause quand tu as fini.'],
    transcription: ['Je note…', ''],
    reflexion: ['Merlin réfléchit…', 'Touche le cercle pour l’interrompre.'],
    parole: ['Merlin parle', 'Parle par-dessus, ou touche le cercle, pour l’interrompre.'],
    pause: ['En pause', 'Merlin n’écoute plus. Touche « Reprendre » pour continuer.']
  };
  async function demarrerConversation() {
    if (!data.dicteeServeur) return toast('Conversation', 'Installe d’abord la voix de Merlin sur le serveur (voir README : VOIX_URL).', 'info');
    (document.activeElement as HTMLElement | null)?.blur?.();
    await conv.demarrer();
    if (etatConv === 'arret') return;
    allerEnBas();
    chargerVoix();
    try {
      verrouEcran = (await (navigator as any).wakeLock?.request('screen')) ?? null; // l'écran ne s'éteint pas en pleine conversation
    } catch {
      /* refusé : sans importance */
    }
  }
  function terminerConversation() {
    conv.arreter();
    tourVocal = false;
    verrouEcran?.release().catch(() => {});
    verrouEcran = null;
  }
  // Choix de la voix (serveur vocal seulement), gardé sur le serveur pour tous les appareils
  let voixListe = $state<{ id: string }[]>([]);
  let voixChoisie = $state('');
  async function chargerVoix() {
    if (!data.voixServeur || voixListe.length) return;
    const r = await api<{ voix: { id: string }[]; choisie: string }>('/api/voix/liste').catch(() => null);
    if (r) {
      voixListe = r.voix;
      voixChoisie = r.choisie;
    }
  }
  async function changerVoix(v: string) {
    voixChoisie = v;
    await api('/api/reglages', { method: 'POST', json: { voix: v } }).catch(() => {});
    refreshAll();
    if (etatConv === 'ecoute' || etatConv === 'pause') apercuVoix(v).catch(() => {});
  }
  function toucherOrbe() {
    if (etatConv === 'reflexion') {
      conv.interrompre();
      if (enCours) arreter();
    } else if (etatConv === 'parole') conv.interrompre();
    else if (etatConv === 'pause') conv.basculerPause();
  }
  // Changer de séance coupe la conversation (un id dérivé : refreshAll() ne la coupe pas).
  const idSeance = $derived(data.conversation.id);
  $effect(() => {
    idSeance;
    return () => terminerConversation();
  });
  let fil = $state<HTMLDivElement>();
  let contenuFil = $state<HTMLDivElement>();
  let bas = $state<HTMLDivElement>();
  let collerEnBas = true;
  let source: EventSource | null = null;
  let renommer = $state(false);
  let titre = $state('');

  const existants = $derived(new Set(Object.keys(data.titres)));
  const cle = (c: Cible) => (c.genre === 'markdown' ? `m:${c.titre}:${c.contenu.length}` : `${c.genre}:${'slug' in c ? c.slug : c.id}`);

  // Changement de séance : on repart des données du serveur, et on se place sur le dernier message.
  let idCourant = '';
  $effect(() => {
    if (data.conversation.id !== idCourant) {
      idCourant = data.conversation.id;
      source?.close();
      messages = data.messages;
      enCours = data.enCours;
      edition = null;
      direct = null;
      qcmEvt = null;
      progEvt = null;
      lettre = '';
      replie = false;
      cibles = [];
      panneauOuvert = false;
      titre = data.conversation.titre;
      collerEnBas = enBas = true;
      // Ce que Merlin a montré dans cette séance revient dans le panneau (sans l'ouvrir).
      for (const m of data.messages) for (const c of m.extras?.cibles ?? []) ajouterCible(c);
      if (enCours) suivre();
      tick().then(() => defiler(true));
    }
  });

  const dernier = $derived(messages.at(-1));
  const position = $derived.by(() => {
    if (direct?.extras.progression) return direct.extras.progression;
    if (progEvt && progEvt.apres >= messages.length) return progEvt;
    for (const m of [...messages].reverse()) {
      if (m.role !== 'assistant') continue;
      if (m.extras?.progression) return m.extras.progression;
      const p = lirePosition(m.contenu);
      if (p) return p;
    }
    return progEvt;
  });
  // Le QCM en attente de réponse : celui que Merlin a posé avec l'outil (gardé avec le message),
  // sinon un QCM écrit dans son texte (« A. … B. … C. … »).
  const qcm = $derived.by((): QcmChat | null => {
    if (enCours || dernier?.role !== 'assistant') return null;
    if (dernier.extras?.qcm) return dernier.extras.qcm;
    if (qcmEvt && qcmEvt.apres >= messages.length - 1) return qcmEvt;
    const o = lireQcm(dernier.contenu);
    return o ? { question: '', options: o, confiance: true } : null;
  });
  // La question est déjà dans le message de Merlin la plupart du temps : on ne la répète pas.
  const brut = (t: string) => t.toLowerCase().replace(/\\[a-z]+|[^a-z0-9àâçéèêëîïôûùüÿœ]/g, '');
  const questionQcm = $derived(qcm?.question && !brut(dernier?.contenu ?? '').includes(brut(qcm.question).slice(0, 30)) ? qcm.question : '');
  $effect(() => {
    if (qcm) epreuve = true;
  });
  // Le champ de pensée (réponse · confiance · pensée) ne s'ouvre de lui-même que pour une vraie
  // épreuve : un QCM, ou une question où Merlin demande ta confiance ou ta pensée brute.
  // Pour une simple question (« on continue ? »), il reste fermé : le bouton « Épreuve » l'ouvre.
  const demandeEpreuve = (md: string) => {
    const fin = md.replace(/```[\s\S]*?```/g, '').trim().slice(-500);
    return fin.includes('?') && /confiance|pensée brute|·\s*\d{0,3}\s*%|\b\d{1,3}\s?%\s*·|épreuve/i.test(fin);
  };
  let dernierAuto = 0;
  $effect(() => {
    const d = messages.at(-1);
    if (enCours || d?.role !== 'assistant' || d.id === dernierAuto) return;
    dernierAuto = d.id;
    if (demandeEpreuve(d.contenu)) epreuve = true;
  });

  // ─── Défilement ───────────────────────────────────────────────────────
  // Le fil est la seule chose qui défile, sur téléphone comme sur ordinateur : la position est fiable,
  // et la zone de saisie ne change jamais la hauteur de la page (fini les clignotements).
  // Pendant que Merlin écrit, on suit le texte jusqu'à ce que le début de sa réponse arrive en haut
  // de l'écran, puis la vue reste immobile pour qu'on lise à son rythme (en redescendant tout en bas,
  // on recommence à suivre).
  function defiler(forcer = false) {
    if (!fil || !(forcer || collerEnBas)) return;
    let cible = fil.scrollHeight;
    const vivant = direct && !forcer ? fil.querySelector<HTMLElement>('.message.vivant') : null;
    if (vivant) {
      const butee = vivant.getBoundingClientRect().top - fil.getBoundingClientRect().top + fil.scrollTop - 16;
      if (fil.scrollTop <= butee + 2 && butee < fil.scrollHeight - fil.clientHeight) {
        cible = butee;
        collerEnBas = enBas = false; // la butée est atteinte : on ne suit plus, même après la fin du tour
      }
    }
    if (cible > fil.scrollTop) fil.scrollTop = cible;
  }
  // Remonter dans la conversation replie la zone de saisie (et le clavier) : lecture sans encombrement.
  // On ne replie que sur un geste de Pat (molette, doigt, touches), jamais sur un défilement automatique.
  let replie = $state(false);
  let dernierGeste = 0;
  let dernierHaut = 0;
  const geste = () => (dernierGeste = performance.now());
  function surDefilement() {
    if (!fil) return;
    const haut = fil.scrollTop;
    const reste = fil.scrollHeight - haut - fil.clientHeight;
    const monte = haut < dernierHaut - 2;
    dernierHaut = haut;
    collerEnBas = reste < 60;
    enBas = reste < 160;
    if (reste < 40) replie = false;
    else if (monte && reste > 220 && performance.now() - dernierGeste < 600 && !replie) {
      replie = true;
      const actif = document.activeElement as HTMLElement | null;
      if (actif && bas?.contains(actif)) actif.blur(); // referme le clavier du téléphone
    }
  }
  async function allerEnBas(focus = false) {
    collerEnBas = enBas = true;
    replie = false;
    await tick();
    fil?.scrollTo({ top: fil.scrollHeight, behavior: direct ? 'instant' : 'smooth' }); // un texte qui s'écrit distancerait le défilement doux
    if (focus && !mobile) composeur?.focus();
  }
  // La zone de saisie flotte au-dessus du fil : le fil réserve sa hauteur (seulement quand elle est dépliée,
  // pour que replier ne fasse pas bouger le texte qu'on lit).
  let hBas = $state(140);
  $effect(() => {
    if (!bas) return;
    const ro = new ResizeObserver(() => {
      if (replie || !bas) return;
      const h = Math.ceil(bas.offsetHeight);
      if (Math.abs(h - hBas) > 1) {
        hBas = h;
        requestAnimationFrame(() => defiler());
      }
    });
    ro.observe(bas);
    return () => ro.disconnect();
  });
  // Le contenu grandit après coup (images, maths, polices, simulation) : on reste collé en bas si on y était.
  $effect(() => {
    if (!contenuFil) return;
    const ro = new ResizeObserver(() => defiler());
    ro.observe(contenuFil);
    return () => ro.disconnect();
  });

  // ─── Panneau ──────────────────────────────────────────────────────────
  // Sur téléphone, le panneau est plein écran : le geste « retour » le referme.
  function ouvrirPanneau() {
    panneauOuvert = true;
    nouveauMontre = false;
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

  function ajouterCible(c: Cible): number {
    const i = cibles.findIndex((x) => cle(x) === cle(c));
    if (i >= 0) {
      cibles[i] = c;
      return i;
    }
    cibles = [...cibles.slice(-7), c];
    return cibles.length - 1;
  }
  /** Pat ouvre quelque chose (carte dans le fil, lien [[notion]]) */
  function afficher(c: Cible) {
    cibleActive = ajouterCible(c);
    if (!panneauOuvert) ouvrirPanneau();
  }
  /** Merlin montre quelque chose pendant qu'il répond : à côté sur ordinateur ; sur téléphone,
   *  une carte dans le fil (on ne coupe pas la lecture en plein écran). */
  function montre(c: Cible) {
    const i = ajouterCible(c);
    if (mobile) {
      if (!panneauOuvert) nouveauMontre = true;
      else cibleActive = i;
      return;
    }
    cibleActive = i;
    if (!panneauOuvert) ouvrirPanneau();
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
    direct = { contenu: '', outils: [], commentaires: [], reflechit: false, extras: {} };
    const id = data.conversation.id;
    source = new EventSource(`/api/salle/${id}/flux`);
    source.onmessage = async (ev) => {
      const t = JSON.parse(ev.data);
      if (!direct || id !== data.conversation.id) return;
      switch (t.t) {
        case 'debut':
          // (re)connexion : le serveur rejoue tout le tour depuis le début
          direct = { contenu: '', outils: [], commentaires: [], reflechit: false, extras: {} };
          recu = 0;
          break;
        case 'delta':
          direct.contenu += t.texte;
          direct.reflechit = false;
          if (tourVocal) {
            recu += t.texte.length;
            if (recu > dejaDit) conv.recevoir(t.texte.slice(t.texte.length - (recu - dejaDit)));
            dejaDit = Math.max(dejaDit, recu);
          }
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
        case 'etape':
          (direct.extras.deroule ??= [])[t.i] = t.etape;
          break;
        case 'qcm':
          direct.extras.qcm = t.qcm;
          break;
        case 'progression':
          direct.extras.progression = { etape: t.etape, total: t.total, nom: t.nom };
          break;
        case 'afficher': {
          const l = (direct.extras.cibles ??= []);
          if (!l.some((c) => cle(c) === cle(t.cible))) {
            l.push(t.cible);
            montre(t.cible);
          }
          break;
        }
        case 'erreur':
          toast('Merlin', t.message, 'alerte');
          break;
        case 'fin':
        case 'aucun':
          if (tourVocal) conv.finReponse();
          tourVocal = false;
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
  }

  // ─── Copier, modifier, supprimer un message (comme un chat classique) ───
  let edition = $state<MessageChat | null>(null);
  // « Écouter » : Merlin lit son message à voix haute, avec la voix choisie (un seul message à la fois).
  async function lireMessage(m: MessageChat) {
    await lecteur.lire(String(m.id), m.contenu, voixChoisie || data.voix);
    if (lecteur.erreur) toast('Lecture impossible', lecteur.erreur, 'alerte');
  }
  async function actionMessage(m: MessageChat, a: 'copier' | 'modifier' | 'supprimer' | 'ecouter') {
    if (a === 'ecouter') return lireMessage(m);
    if (a === 'copier') {
      try {
        await navigator.clipboard.writeText(m.contenu);
        toast('Copié', '', 'info');
      } catch {
        toast('Copie impossible', 'Le navigateur refuse l’accès au presse-papiers.', 'alerte');
      }
      return;
    }
    if (enCours) return toast('Patience', 'Merlin répond encore : attends la fin du tour.', 'info');
    if (a === 'modifier') {
      edition = m;
      composeur.remplir(m.contenu);
      for (const p of m.pieces) composeur.joindre(p);
      return;
    }
    if (!confirm('Supprimer ce message et la réponse de Merlin ?')) return;
    try {
      await api(`/api/salle/${data.conversation.id}/message/${m.id}?mode=supprimer`, { method: 'DELETE' });
      if (edition?.id === m.id) annulerEdition();
      await recharger();
    } catch (e) {
      toast('Suppression impossible', (e as Error).message, 'alerte');
    }
  }
  function annulerEdition() {
    edition = null;
    composeur.vider();
  }

  async function envoyer(texte: string, pieces: string[], parle = false): Promise<boolean> {
    lecteur.arreter(); // Merlin se tait quand Pat répond
    if (edition) {
      // le message modifié et tout ce qui le suit disparaissent avant l'envoi de la nouvelle version
      const id = edition.id;
      try {
        await api(`/api/salle/${data.conversation.id}/message/${id}?mode=modifier`, { method: 'DELETE' });
      } catch (e) {
        toast('Modification impossible', (e as Error).message, 'alerte');
        return false;
      }
      edition = null;
      messages = messages.filter((m) => m.id < id);
    }
    // En conversation, ce qui est tapé reçoit aussi une réponse dite à voix haute.
    const vocal = parle || (convActive && etatConv !== 'pause');
    if (parle && enCours) {
      // Pat a coupé la parole à Merlin : on arrête sa réponse avant d'envoyer la nouvelle phrase.
      tourVocal = false;
      await arreter();
      for (let i = 0; i < 50 && enCours; i++) await new Promise((r) => setTimeout(r, 100));
      if (enCours) {
        toast('Conversation', 'Merlin n’a pas encore fini : réessaie dans un instant.', 'info');
        return false;
      }
    }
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
      replie = false;
      await tick();
      defiler(true);
      await api(`/api/salle/${data.conversation.id}`, { method: 'POST', json: { texte, pieces, voix: vocal } });
      qcmEvt = null;
      epreuve = false;
      tourVocal = vocal && convActive;
      dejaDit = 0;
      recu = 0;
      if (tourVocal) conv.preparerReponse();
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

  function choisir(l: string) {
    epreuve = true;
    lettre = lettre === l ? '' : l;
    if (!mobile) composeur?.focus();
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

  // ─── Accueil d'une séance vide ────────────────────────────────────────
  const salut = $derived.by(() => {
    const h = new Date().getHours();
    const p = data.prenom;
    if (h < 5) return `Encore debout, ${p} ?`;
    if (h < 12) return `Bonjour, ${p}.`;
    if (h < 18) return `Bon après-midi, ${p}.`;
    return `Bonsoir, ${p}.`;
  });
  const moment = $derived.by(() => {
    const h = new Date().getHours();
    return h < 5 ? 'cette nuit' : h < 12 ? 'ce matin' : h < 18 ? 'cet après-midi' : 'ce soir';
  });
  const precedente = $derived(data.conversations.find((c) => c.id !== data.conversation.id && c.titre !== 'Nouvelle séance'));
  const departs = [
    { texte: 'Apprends-moi ', libelle: 'Apprends-moi…', icone: 'grimoire', remplir: true },
    { texte: "Où j'en suis ?", libelle: "Où j'en suis ?", icone: 'graphe' },
    { texte: "Qu'est-ce que j'ai demain ?", libelle: 'Mon horaire de demain', icone: 'histoire' },
    { texte: 'Quoi de neuf sur Moodle ?', libelle: 'Quoi de neuf sur Moodle ?', icone: 'cloche' },
    { texte: 'Retiens que ', libelle: 'Retiens que…', icone: 'memoire', remplir: true }
  ];

  // ─── Poignée de largeur du panneau (ordinateur) ───────────────────────
  let salle = $state<HTMLDivElement>();
  function redimensionner(e: PointerEvent) {
    if (!salle) return;
    e.preventDefault();
    const cible = e.currentTarget as HTMLElement;
    cible.setPointerCapture(e.pointerId);
    const r = salle.getBoundingClientRect();
    const bouge = (ev: PointerEvent) => {
      largeurPanneau = Math.round(Math.min(72, Math.max(28, ((r.right - ev.clientX) / r.width) * 100)));
    };
    const fin = () => {
      cible.removeEventListener('pointermove', bouge);
      cible.removeEventListener('pointerup', fin);
      try {
        localStorage.setItem('atelier-largeur-panneau', String(largeurPanneau));
      } catch {
        /* stockage indisponible */
      }
    };
    cible.addEventListener('pointermove', bouge);
    cible.addEventListener('pointerup', fin);
  }

  onMount(() => {
    try {
      seancesReduites = !!localStorage.getItem('atelier-seances-reduites');
      const l = Number(localStorage.getItem('atelier-largeur-panneau'));
      if (l >= 28 && l <= 72) largeurPanneau = l;
    } catch {
      /* stockage indisponible */
    }
    const mq = matchMedia('(max-width: 860px)');
    const mqLarge = matchMedia('(min-width: 1701px)');
    const majMobile = () => {
      mobile = mq.matches;
      large = mqLarge.matches;
    };
    majMobile();
    mq.addEventListener('change', majMobile);
    mqLarge.addEventListener('change', majMobile);
    // Hors d'un tour de l'Atelier (Merlin travaille ailleurs) : les événements arrivent par le flux général.
    const fin = ecouter((e) => {
      if (enCours) return; // pendant un tour, tout arrive par le flux de la séance
      if (e.type === 'afficher') montre(e.cible);
      else if (e.type === 'qcm') {
        const options = [...e.options, ...(e.jeNeSaisPas ? ['je ne sais pas'] : [])].map((texte, i) => ({ lettre: String.fromCharCode(65 + i), texte }));
        qcmEvt = { question: e.question, options, confiance: e.confiance !== false, apres: messages.length };
      } else if (e.type === 'progression') progEvt = { etape: e.etape, total: e.total, nom: e.nom, apres: messages.length };
    });
    // Revenir sur l'onglet (téléphone déverrouillé) : on rattrape la réponse arrivée entre-temps.
    const visible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!enCours) recharger().catch(() => {});
      else if (!source || source.readyState === EventSource.CLOSED) suivre();
    };
    document.addEventListener('visibilitychange', visible);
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
      lecteur.arreter();
      fin();
      mq.removeEventListener('change', majMobile);
      mqLarge.removeEventListener('change', majMobile);
      document.removeEventListener('visibilitychange', visible);
      source?.close();
    };
  });
</script>

<svelte:head><title>{data.conversation.titre} · Salle d'étude</title></svelte:head>

<div
  class="salle"
  bind:this={salle}
  class:avec-panneau={panneauOuvert && cibles.length}
  class:seances-reduites={seancesReduites}
  style:--l-panneau="{largeurPanneau}%"
>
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
    <p class="muet petit-texte aide">Une séance par sujet : Merlin relit alors sa mémoire à jour.</p>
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
        {#if cibles.length}
          <button
            class="bouton petit montre-btn"
            class:on={panneauOuvert}
            class:nouveau={nouveauMontre}
            onclick={() => (panneauOuvert ? fermerPanneau() : ouvrirPanneau())}
            title="Ce que Merlin a montré"
            aria-label="Ce que Merlin a montré ({cibles.length})"
          >
            <Icone nom="simulation" taille={16} /> <span class="n">{cibles.length}</span>
          </button>
        {/if}
        <button class="bouton discret petit" class:on={data.conversation.epinglee} onclick={epingler} title="Épingler" aria-label="Épingler"><Icone nom="epingle" taille={17} /></button>
        <button class="bouton discret petit" onclick={supprimer} title="Effacer" aria-label="Effacer la séance"><Icone nom="poubelle" taille={17} /></button>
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
    <div
      class="fil"
      bind:this={fil}
      onscroll={surDefilement}
      onwheel={(e) => e.deltaY < 0 && geste()}
      ontouchmove={geste}
      onkeydown={(e) => ['ArrowUp', 'PageUp', 'Home'].includes(e.key) && geste()}
      onclick={clicFil}
      role="log"
      aria-live="polite"
      style:--h-bas="{hBas}px"
    >
      <div class="contenu-fil" bind:this={contenuFil}>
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
            <h2>{salut}</h2>
            <p class="sous-titre">Que veux-tu apprendre {moment} ? La chandelle est allumée.</p>
            {#if data.dues || precedente}
              <div class="suggestions">
                {#if data.dues}
                  <button class="suggestion forge" onclick={() => envoyer('Forge.', [])}>
                    <span class="ic"><Icone nom="forge" taille={20} /></span>
                    <span class="txt"><strong>Forger {data.dues} notion{data.dues > 1 ? 's' : ''}</strong><small>{data.dues > 1 ? 'Elles attendent' : 'Elle attend'} d’être éprouvée{data.dues > 1 ? 's' : ''}</small></span>
                    <span aria-hidden="true">›</span>
                  </button>
                {/if}
                {#if precedente}
                  <a class="suggestion" href="/salle/{precedente.id}">
                    <span class="ic"><Icone nom="salle" taille={20} /></span>
                    <span class="txt"><strong>Reprendre « {precedente.titre} »</strong><small>{dateRelative(precedente.maj)}</small></span>
                    <span aria-hidden="true">›</span>
                  </a>
                {/if}
              </div>
            {/if}
            <div class="departs">
              {#each departs as d}
                <button class="bouton" onclick={() => (d.remplir ? composeur.remplir(d.texte) : envoyer(d.texte, []))}><Icone nom={d.icone} taille={15} /> {d.libelle}</button>
              {/each}
            </div>
            <p class="muet petit-texte astuce">Le bouton <strong>Épreuve</strong> donne le format « réponse · confiance · pensée brute ». Ta pensée compte plus que ta réponse.</p>
          </div>
        {/if}
        {#each messages as m (m.id)}
          <Message {m} titres={data.titres} {existants} onouvrir={afficher} onrepondre={repondre} onaction={m.id > 0 ? (a) => actionMessage(m, a) : undefined} peutEcouter={data.voixServeur} ecoute={lecteur.id === String(m.id) ? lecteur.etat : 'repos'} />
        {/each}
        {#if direct}
          <Message
            m={{ role: 'assistant', contenu: direct.contenu, outils: [], pieces: [], statut: 'ok', cree: '', extras: direct.extras }}
            titres={data.titres}
            {existants}
            enDirect
            outilsDirect={direct.outils}
            commentaires={direct.commentaires}
            reflechit={direct.reflechit}
            onouvrir={afficher}
            onrepondre={repondre}
          />
        {/if}
        {#if qcm}
          <div class="qcm" role="radiogroup" aria-label="Choix de réponse">
            {#if questionQcm}<p class="q">{@html rendreLigne(questionQcm)}</p>{/if}
            {#each qcm.options as o}
              <button class="option" role="radio" aria-checked={lettre === o.lettre} class:on={lettre === o.lettre} onclick={() => choisir(o.lettre)}>
                <strong>{o.lettre}</strong> <span>{@html rendreLigne(o.texte)}</span>
              </button>
            {/each}
            <p class="consigne muet">
              {#if lettre}Bien. {qcm.confiance ? 'Règle ta confiance, ' : ''}écris ta pensée brute en dessous, puis envoie.{:else}Choisis une réponse{qcm.confiance ? ', puis dis à quel point tu en es sûr' : ''}.{/if}
            </p>
          </div>
        {/if}
      </div>
    </div>

    <div class="bas" class:replie bind:this={bas}>
      {#if replie}
        <button class="reprendre" onclick={() => allerEnBas(true)}>
          <Icone nom="crayon" taille={15} />
          {enAttente.length ? 'Merlin attend ta réponse' : qcm ? 'Répondre au QCM' : composeur?.brouillon() ? 'Reprendre ton brouillon' : enCours ? 'Merlin écrit…' : 'Répondre'}
          <span aria-hidden="true">↓</span>
        </button>
      {:else if !enBas && messages.length}
        <button class="vers-bas" onclick={() => allerEnBas()} aria-label="Aller au dernier message">↓</button>
      {/if}
      {#if convActive}
        <div class="conversation" data-etat={etatConv} style="--niveau: {niveauConv.toFixed(2)}" role="status" aria-live="polite">
          <button class="orbe" onclick={toucherOrbe} aria-label={etatConv === 'parole' || etatConv === 'reflexion' ? 'Interrompre Merlin' : LIBELLES[etatConv][0]}>
            <span class="coeur"></span>
          </button>
          <div class="conv-texte">
            <strong>{LIBELLES[etatConv][0]}</strong>
            {#if LIBELLES[etatConv][1]}<span>{LIBELLES[etatConv][1]}</span>{/if}
          </div>
          <div class="conv-actions">
            {#if voixListe.length > 1}
              <select class="choix-voix" value={voixChoisie} onchange={(e) => changerVoix((e.target as HTMLSelectElement).value)} aria-label="Voix de Merlin" title="Voix de Merlin">
                {#each voixListe as v}<option value={v.id}>{v.id[0].toUpperCase() + v.id.slice(1)}</option>{/each}
              </select>
            {/if}
            <button class="bouton petit" onclick={() => conv.basculerPause()} aria-label={etatConv === 'pause' ? 'Reprendre' : 'Pause'}>
              <Icone nom={etatConv === 'pause' ? 'jouer' : 'pause'} taille={14} /> <span class="lib">{etatConv === 'pause' ? 'Reprendre' : 'Pause'}</span>
            </button>
            <button class="bouton petit" onclick={terminerConversation} aria-label="Terminer la conversation">
              <Icone nom="fermer" taille={14} /> <span class="lib">Terminer</span>
            </button>
          </div>
        </div>
      {/if}
      {#if enAttente.length && !replie}
        <button class="attente-merlin" onclick={voirDemande}>
          <span aria-hidden="true">✋</span>
          {enAttente[0].genre === 'approbation' ? 'Merlin attend ton accord' : 'Merlin te pose une question'}
          <span aria-hidden="true">↑</span>
        </button>
      {/if}
      <div class="composeur-boite" hidden={convActive}>
        {#if menuCmd !== null}
          <Commandes
            bind:this={commandes}
            conversation={data.conversation.id}
            filtre={menuCmd}
            recherche={menuParBouton}
            {enCours}
            attente={enAttente.some((e) => e.genre === 'approbation')}
            reglages={{ modele: data.conversation.modele, fournisseur: data.conversation.fournisseur, raisonnement: data.conversation.raisonnement }}
            onaction={actionCommande}
            onfermer={() => (menuCmd = null)}
          />
        {/if}
        {#if edition}
          <div class="edition">
            <Icone nom="crayon" taille={14} /> <span>Modification d’un message : la suite de la conversation sera remplacée.</span>
            <button class="bouton discret" onclick={annulerEdition}>Annuler</button>
          </div>
        {/if}
        <Composeur
          bind:this={composeur}
          {enCours}
          qcm={qcm?.options ?? null}
          confiance={qcm ? qcm.confiance : true}
          dicteeServeur={data.dicteeServeur}
          bind:epreuve
          bind:lettre
          onenvoyer={(t, p) => envoyer(t, p)}
          onstop={arreter}
          onorienter={orienter}
          oncommandes={(f, bouton) => ((menuCmd = f), (menuParBouton = !!bouton))}
          onvalidercommande={(t) => commandes?.valider(t)}
          onconversation={data.dicteeServeur && conv.disponible ? demarrerConversation : undefined}
        />
      </div>
    </div>
  </section>

  {#if panneauOuvert && cibles.length}
    {#if !mobile}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="poignee-largeur" onpointerdown={redimensionner} title="Glisser pour élargir" aria-hidden="true"></div>
    {/if}
    <div class="cote-panneau" class:plein-ecran={mobile}>
      <Panneau bind:cibles bind:actif={cibleActive} titres={data.titres} onfermer={fermerPanneau} plein={mobile} />
    </div>
  {/if}
</div>

<style>
  .salle {
    position: relative;
    display: grid;
    grid-template-columns: 260px minmax(0, 1fr);
    height: 100dvh;
  }
  .salle.avec-panneau {
    grid-template-columns: 260px minmax(340px, 1fr) 0 minmax(340px, var(--l-panneau));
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
    margin: auto 0.3rem 0;
    padding-top: 0.8rem;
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
    grid-template-columns: minmax(340px, 1fr) 0 minmax(340px, var(--l-panneau));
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
  /* La salle de lecture : une chandelle près de la saisie, le clair de lune par la fenêtre,
     et des rayonnages de livres sur les côtés quand l'écran est assez large. Tout reste en
     retrait du texte : la colonne de lecture garde un fond uni. */
  .chat {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    isolation: isolate;
    background:
      radial-gradient(ellipse 50% 38% at 6% 100%, var(--lueur), transparent 72%),
      radial-gradient(ellipse 28% 22% at 4% 104%, var(--lueur), transparent 70%),
      radial-gradient(ellipse 42% 32% at 100% 0%, var(--lune), transparent 70%);
  }
  .chat::before,
  .chat::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    width: calc((100% - 820px) / 2);
    z-index: -1;
    pointer-events: none;
    background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='120'%3E%3Cg fill-opacity='.55'%3E%3Crect x='2' y='30' width='11' height='80' fill='%237a2a22'/%3E%3Crect x='13' y='40' width='9' height='70' fill='%232f4a3a'/%3E%3Crect x='23' y='22' width='13' height='88' fill='%233a3f5a'/%3E%3Crect x='37' y='44' width='8' height='66' fill='%238a6a2a'/%3E%3Crect x='47' y='26' width='12' height='84' fill='%235a2a3a'/%3E%3Crect x='60' y='36' width='13' height='74' fill='%236b5233'/%3E%3Crect x='75' y='20' width='10' height='90' fill='%237a2a22'/%3E%3Crect x='86' y='32' width='14' height='78' fill='%232f4a3a'/%3E%3Crect x='103' y='50' width='9' height='60' fill='%233a3f5a' transform='rotate%28-9 107 110%29'/%3E%3Crect x='114' y='24' width='12' height='86' fill='%238a6a2a'/%3E%3Crect x='127' y='38' width='11' height='72' fill='%236b5233'/%3E%3C/g%3E%3Cg fill='%23e8c98a' fill-opacity='.22'%3E%3Crect x='2' y='40' width='11' height='2'/%3E%3Crect x='23' y='32' width='13' height='2'/%3E%3Crect x='23' y='98' width='13' height='2'/%3E%3Crect x='47' y='36' width='12' height='2'/%3E%3Crect x='75' y='30' width='10' height='2'/%3E%3Crect x='75' y='100' width='10' height='2'/%3E%3Crect x='114' y='34' width='12' height='2'/%3E%3C/g%3E%3Crect x='0' y='110' width='140' height='7' fill='%233e2a17' fill-opacity='.7'/%3E%3Crect x='0' y='117' width='140' height='3' fill='%23000' fill-opacity='.25'/%3E%3C/svg%3E") repeat;
    opacity: var(--etageres);
    -webkit-mask-image: linear-gradient(to var(--vers, right), #000 45%, transparent), linear-gradient(#000 70%, transparent);
    -webkit-mask-composite: source-in;
    mask-image: linear-gradient(to var(--vers, right), #000 45%, transparent), linear-gradient(#000 70%, transparent);
    mask-composite: intersect;
  }
  .chat::before {
    left: 0;
  }
  .chat::after {
    right: 0;
    --vers: left;
    background-position: 70px 60px;
  }
  .tete {
    flex-shrink: 0;
    z-index: 5;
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
  .montre-btn {
    position: relative;
    margin-right: 0.2rem;
  }
  .montre-btn.nouveau::after {
    content: '';
    position: absolute;
    top: -3px;
    right: -3px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 2px var(--fond), 0 0 10px var(--accent);
    animation: pulse-point 1.4s ease-in-out infinite;
  }
  @keyframes pulse-point {
    50% {
      transform: scale(1.35);
    }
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
    background: color-mix(in srgb, var(--surface-2) 92%, var(--fond));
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
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
    padding: 1.4rem 1rem calc(var(--h-bas) + 1rem);
    scroll-padding-bottom: var(--h-bas);
  }
  .contenu-fil {
    display: flex;
    flex-direction: column;
    gap: 1.3rem;
    min-height: 100%;
  }

  /* ─── Accueil d'une séance vide ─── */
  .accueil {
    margin: auto;
    max-width: 580px;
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
    font-size: 1.8rem;
    text-wrap: balance;
  }
  .accueil p {
    margin: 0;
  }
  .sous-titre {
    color: var(--encre-2);
    font-style: italic;
  }
  .suggestions {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    width: 100%;
    max-width: 440px;
    margin-top: 1.1rem;
  }
  .suggestion {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.6rem 0.9rem 0.6rem 0.6rem;
    border: 1px solid var(--bord-fort);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--ombre);
    color: var(--encre);
    text-decoration: none;
    text-align: left;
    cursor: pointer;
    font-size: 1rem;
  }
  .suggestion:hover {
    border-color: var(--accent);
  }
  .suggestion .ic {
    display: grid;
    place-items: center;
    width: 2.4rem;
    height: 2.4rem;
    flex-shrink: 0;
    border-radius: 10px;
    background: var(--accent-doux);
    color: var(--accent-encre);
  }
  .suggestion.forge .ic {
    background: var(--accent);
    color: var(--sur-accent);
    box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 40%, transparent);
  }
  .suggestion .txt {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }
  .suggestion strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .suggestion small {
    color: var(--encre-3);
    font-size: 0.82rem;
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
  .departs .bouton :global(svg) {
    color: var(--accent);
  }
  .astuce {
    font-style: italic;
    max-width: 30rem;
    text-wrap: balance;
  }

  /* ─── QCM, dans le fil, sous la question de Merlin ─── */
  .qcm {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    max-width: 780px;
    width: 100%;
    margin: -0.4rem auto 0;
    padding-left: calc(32px + 0.75rem);
    animation: apparait 0.25s ease-out;
  }
  .qcm .q {
    margin: 0 0 0.2rem;
    font-weight: 600;
  }
  .option {
    display: flex;
    gap: 0.7rem;
    align-items: center;
    text-align: left;
    padding: 0.6rem 0.85rem;
    min-height: 3rem;
    border: 1px solid var(--bord-fort);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--ombre);
    cursor: pointer;
    font-size: 1rem;
    line-height: 1.35;
    color: var(--encre);
    transition: border-color 0.15s, background 0.15s, transform 0.1s;
  }
  .option:hover {
    border-color: var(--accent);
  }
  .option:active {
    transform: scale(0.99);
  }
  .option.on {
    background: var(--accent-doux);
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent) inset, 0 0 18px color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .option strong {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--bord);
    font-family: var(--police-titre);
    font-weight: 400;
    font-size: 1.15rem;
    color: var(--accent-encre);
  }
  .option.on strong {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--sur-accent);
  }
  .consigne {
    margin: 0.15rem 0 0;
    font-size: 0.88rem;
    font-style: italic;
  }

  /* ─── Bas : la zone de saisie flotte au-dessus du fil ─── */
  .bas {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 4;
    padding: 1.2rem 1rem calc(0.8rem + env(safe-area-inset-bottom));
    background: linear-gradient(to top, var(--fond) 62%, color-mix(in srgb, var(--fond) 0%, transparent));
    pointer-events: none;
  }
  .bas > :global(*) {
    pointer-events: auto;
  }
  /* Conversation vocale : un cercle qui respire avec la voix, l'état en clair, et deux boutons */
  .conversation {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    max-width: 820px;
    margin: 0 auto;
    padding: 0.7rem 0.9rem;
    border: 1px solid var(--bord-fort);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--ombre-forte);
  }
  .orbe {
    position: relative;
    flex: none;
    width: 3.2rem;
    height: 3.2rem;
    border: none;
    border-radius: 50%;
    background: var(--accent-doux);
    cursor: pointer;
    display: grid;
    place-items: center;
  }
  .orbe::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: var(--accent);
    opacity: 0.25;
    transform: scale(calc(1 + var(--niveau, 0) * 0.45));
    transition: transform 0.08s linear;
  }
  .coeur {
    position: relative;
    width: 1.4rem;
    height: 1.4rem;
    border-radius: 50%;
    background: var(--accent);
    transform: scale(calc(0.85 + var(--niveau, 0) * 0.5));
    transition: transform 0.08s linear;
  }
  .conversation[data-etat='reflexion'] .coeur,
  .conversation[data-etat='transcription'] .coeur {
    animation: pense 1.1s ease-in-out infinite;
  }
  .conversation[data-etat='parole'] .coeur {
    border-radius: 30%;
    animation: parle 0.6s ease-in-out infinite alternate;
  }
  .conversation[data-etat='pause'] .orbe {
    filter: grayscale(1);
    opacity: 0.6;
  }
  @keyframes pense {
    50% {
      transform: scale(0.6);
      opacity: 0.6;
    }
  }
  @keyframes parle {
    to {
      transform: scale(1.12) rotate(45deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .coeur,
    .orbe::before {
      animation: none !important;
      transition: none;
    }
  }
  .conv-texte {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.3;
  }
  .conv-texte span {
    font-size: 0.85rem;
    opacity: 0.7;
  }
  .conv-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .choix-voix {
    max-width: 7.5rem;
    padding: 0.3rem 0.4rem;
    border: 1px solid var(--bord);
    border-radius: var(--r-petit);
    background: var(--fond);
    color: var(--encre);
    font: inherit;
    font-size: 0.85rem;
  }
  @media (max-width: 640px) {
    .conversation {
      border-radius: var(--r);
      gap: 0.7rem;
    }
    .conv-texte span {
      display: none;
    }
    .conv-actions .lib {
      display: none;
    }
  }
  .composeur-boite {
    position: relative;
    max-width: 820px;
    margin: 0 auto;
  }
  .edition {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    max-width: 820px;
    width: 100%;
    margin: 0 auto 0.4rem;
    padding: 0.3rem 0.4rem 0.3rem 0.9rem;
    border-left: 3px solid var(--accent);
    background: var(--surface);
    border-radius: 6px;
    color: var(--encre-2);
    font-size: 0.85rem;
  }
  .edition span {
    flex: 1;
  }
  /* Merlin attend une réponse : un rappel au-dessus de la zone de saisie */
  .attente-merlin {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    max-width: 820px;
    margin: 0 auto 0.45rem;
    width: 100%;
    padding: 0.5rem 0.9rem;
    border: 1px solid color-mix(in srgb, var(--or) 60%, var(--bord-fort));
    border-radius: 999px;
    background: color-mix(in srgb, var(--or-doux) 70%, var(--surface));
    color: var(--encre);
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--or) 15%, transparent);
  }
  /* En lisant plus haut : la saisie se replie en une pastille */
  .bas.replie {
    padding-top: 0.5rem;
    padding-bottom: calc(0.6rem + env(safe-area-inset-bottom));
    background: none;
  }
  .bas.replie .composeur-boite {
    display: none;
  }
  .reprendre {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 auto;
    padding: 0.5rem 1.1rem;
    min-height: 2.7rem;
    border: 1px solid var(--bord-fort);
    border-radius: 999px;
    background: var(--surface);
    color: var(--encre);
    box-shadow: var(--ombre-forte);
    cursor: pointer;
    font-size: 0.98rem;
    animation: apparait 0.15s ease-out;
  }
  .reprendre :global(svg) {
    color: var(--accent);
  }
  .vers-bas {
    position: absolute;
    top: -1.6rem;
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

  /* ─── Panneau ─── */
  .cote-panneau {
    min-height: 0;
    min-width: 0;
    animation: glisse-droite 0.2s ease-out;
  }
  @keyframes glisse-droite {
    from {
      opacity: 0;
      transform: translateX(24px);
    }
  }
  .poignee-largeur {
    position: relative;
    z-index: 6;
    width: 0;
    cursor: col-resize;
    touch-action: none;
  }
  .poignee-largeur::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -5px;
    width: 10px;
  }
  .poignee-largeur::after {
    content: '';
    position: absolute;
    top: 50%;
    left: -3px;
    width: 6px;
    height: 44px;
    margin-top: -22px;
    border-radius: 3px;
    background: var(--bord-fort);
    opacity: 0;
    transition: opacity 0.15s;
  }
  .poignee-largeur:hover::after {
    opacity: 1;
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
      grid-template-columns: minmax(0, 1fr) 0 minmax(340px, var(--l-panneau));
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
    /* La Salle occupe exactement la partie visible de l'écran (clavier compris) : seul le fil défile. */
    .salle,
    .salle.avec-panneau,
    .salle.seances-reduites.avec-panneau {
      position: fixed;
      left: 0;
      right: 0;
      top: calc(var(--vv-haut, 0px) + env(safe-area-inset-top));
      height: calc(var(--vh-visible, 100dvh) - var(--bas-mobile) - env(safe-area-inset-top));
      grid-template-columns: minmax(0, 1fr);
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
      padding: 1rem 0.8rem calc(var(--h-bas) + 0.6rem);
    }
    .contenu-fil {
      gap: 1.1rem;
    }
    .accueil h2 {
      font-size: 1.5rem;
    }
    .qcm {
      padding-left: 0;
    }
    .option {
      font-size: 0.98rem;
    }
    .bas {
      padding: 0.9rem 0.5rem 0.5rem;
    }
    /* Le panneau devient un écran entier (simulation, notion…), refermé par « ‹ Conversation » ou le geste retour. */
    .cote-panneau.plein-ecran {
      position: fixed;
      z-index: 45;
      inset: 0 0 var(--bas-mobile) 0;
      display: flex;
      flex-direction: column;
      background: var(--surface);
      animation: monte 0.22s ease-out;
    }
    .cote-panneau :global(.panneau) {
      flex: 1;
    }
  }
</style>
