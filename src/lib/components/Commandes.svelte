<script lang="ts">
  // Les commandes d'Hermes depuis l'Atelier (comme l'app de bureau) : « / » dans la zone de saisie,
  // ou le bouton « / ». Ce que l'API HTTP d'Hermes permet est exécuté ; le reste est listé, grisé,
  // avec la raison (terminal ou app de bureau seulement).
  import { onMount, tick } from 'svelte';
  import { api } from '#lib/client/api.ts';
  import { toast } from '#lib/client/direct.svelte.ts';

  type Action =
    | 'nouvelle'
    | 'reessayer'
    | 'exporter'
    | 'arreter'
    | 'orienter'
    | 'approuver'
    | 'message'
    | 'remplir'
    | 'aller'
    | 'actualiser';

  let {
    conversation,
    filtre = '',
    recherche: avecRecherche = false,
    enCours,
    attente,
    reglages,
    onaction,
    onfermer
  }: {
    conversation: string;
    filtre?: string;
    /** ouvert par le bouton : champ de recherche (sinon on filtre depuis la zone de saisie) */
    recherche?: boolean;
    enCours: boolean;
    /** une approbation attend la réponse de Pat */
    attente: boolean;
    reglages: { modele?: string | null; fournisseur?: string | null; raisonnement?: string | null };
    onaction: (action: Action, arg?: string) => void | Promise<void>;
    onfermer: () => void;
  } = $props();

  type Groupe = 'Séance' | 'Modèle et réglages' | 'Contexte et infos' | 'Outils et savoir' | 'Ailleurs seulement';
  type Cmd = {
    nom: string;
    alias?: string[];
    libelle: string;
    detail: string;
    groupe: Groupe;
    /** la commande attend un texte (placeholder) */
    arg?: string;
    visible?: () => boolean;
    faire?: (arg: string) => unknown;
  };
  type Vue = 'liste' | 'modele' | 'raisonnement' | 'contexte' | 'etat' | 'skills' | 'outils';

  let vue = $state<Vue>('liste');
  let enArg = $state<Cmd | null>(null);
  let valeurArg = $state('');
  let recherche = $state('');
  let sel = $state(0);
  let chargement = $state(false);
  let donnees = $state<any>(null);
  let champ = $state<HTMLInputElement>();

  const post = (nom: string, corps: Record<string, unknown> = {}) => api<any>(`/api/salle/${conversation}/commande`, { method: 'POST', json: { nom, ...corps } });
  const ouvrir = async (v: Vue, url: string) => {
    vue = v;
    donnees = null;
    chargement = true;
    try {
      donnees = await api(url);
    } catch (e) {
      donnees = { erreur: (e as Error).message };
    } finally {
      chargement = false;
    }
  };
  const message = (t: string) => onaction('message', t);

  const COMMANDES: Cmd[] = [
    { nom: 'new', alias: ['reset', 'clear'], libelle: 'Nouvelle séance', detail: 'Une page blanche : Merlin relit sa mémoire à jour.', groupe: 'Séance', faire: () => onaction('nouvelle') },
    { nom: 'title', libelle: 'Renommer la séance', detail: 'Ici et chez Hermes.', groupe: 'Séance', arg: 'Nouveau titre', faire: async (t) => (await post('titre', { titre: t }), onaction('actualiser'), toast('Séance renommée', t)) },
    { nom: 'retry', libelle: 'Réessayer', detail: 'Renvoie ta dernière demande à Merlin.', groupe: 'Séance', visible: () => !enCours, faire: () => onaction('reessayer') },
    { nom: 'branch', alias: ['fork'], libelle: 'Bifurquer', detail: 'Copie la séance dans une nouvelle pour essayer une autre piste.', groupe: 'Séance', visible: () => !enCours, faire: async () => onaction('aller', (await post('bifurquer')).id) },
    { nom: 'save', libelle: 'Exporter en Markdown', detail: 'Télécharge la séance (texte, maths, QCM).', groupe: 'Séance', faire: () => onaction('exporter') },
    { nom: 'steer', alias: ['s'], libelle: 'Glisser une consigne', detail: 'Merlin la lit au prochain pas, sans s’interrompre.', groupe: 'Séance', arg: 'Ta consigne', visible: () => enCours, faire: (t) => onaction('orienter', t) },
    { nom: 'stop', libelle: 'Arrêter Merlin', detail: 'Interrompt le tour en cours.', groupe: 'Séance', visible: () => enCours, faire: () => onaction('arreter') },
    { nom: 'approve', libelle: 'Autoriser la commande en attente', detail: 'Une seule fois.', groupe: 'Séance', visible: () => attente, faire: () => onaction('approuver', 'once') },
    { nom: 'deny', libelle: 'Refuser la commande en attente', detail: 'Merlin cherchera autrement.', groupe: 'Séance', visible: () => attente, faire: () => onaction('approuver', 'deny') },
    { nom: 'quit', alias: ['exit'], libelle: 'Clore la séance', detail: 'Termine la session chez Hermes et retourne au tableau.', groupe: 'Séance', faire: async () => (await post('clore'), onaction('aller', '/')) },

    { nom: 'model', libelle: 'Changer de modèle', detail: 'Pour cette séance seulement.', groupe: 'Modèle et réglages', faire: () => ouvrir('modele', '/api/hermes/modeles') },
    { nom: 'reasoning', libelle: 'Effort de raisonnement', detail: 'De « aucun » à « ultra », pour cette séance.', groupe: 'Modèle et réglages', faire: () => (vue = 'raisonnement') },

    { nom: 'status', alias: ['context', 'ctx', 'usage', 'insights'], libelle: 'État et contexte', detail: 'Modèle, jetons, coût, session Hermes.', groupe: 'Contexte et infos', faire: () => ouvrir('contexte', `/api/salle/${conversation}/contexte`) },
    { nom: 'version', alias: ['profile', 'platforms'], libelle: 'Hermes', detail: 'Version et état de la passerelle.', groupe: 'Contexte et infos', faire: () => ouvrir('etat', '/api/hermes/etat') },
    { nom: 'help', libelle: 'Aide', detail: 'Toutes les commandes et ce qu’elles font.', groupe: 'Contexte et infos', faire: () => ((recherche = ''), (vue = 'liste'), (aide = true)) },

    { nom: 'skills', libelle: 'Skills de Merlin', detail: 'Ses savoir-faire ; touche-en un pour le lui demander.', groupe: 'Outils et savoir', faire: () => ouvrir('skills', '/api/hermes/skills') },
    { nom: 'toolsets', alias: ['tools'], libelle: 'Outils disponibles', detail: 'Ce que Merlin peut utiliser.', groupe: 'Outils et savoir', faire: () => ouvrir('outils', '/api/hermes/outils') },
    { nom: 'refine', libelle: 'Retenir les leçons', detail: 'Merlin note ce qu’il faut garder de cette séance.', groupe: 'Outils et savoir', visible: () => !enCours, faire: () => message('Revois cette séance maintenant et enregistre ce qu’il faut en retenir : mémoire, ajustements, grimoire ou skills. Dis-moi en trois lignes ce que tu as gardé.') },
    { nom: 'plan', libelle: 'Planifier sans rien faire', detail: 'Un plan écrit, sans exécuter de commande.', groupe: 'Outils et savoir', arg: 'Pour quoi ?', visible: () => !enCours, faire: (t) => message(`Écris seulement un plan, sans rien exécuter, pour : ${t}`) },
    { nom: 'learn', libelle: 'Apprendre un savoir-faire', detail: 'Merlin en fait un skill réutilisable.', groupe: 'Outils et savoir', arg: 'À partir de quoi ?', visible: () => !enCours, faire: (t) => message(`Apprends un savoir-faire réutilisable (un skill) à partir de : ${t}`) },

    { nom: 'compress', alias: ['compact'], libelle: 'Compresser le contexte', detail: 'Hermes le fait de lui-même quand il le faut ; à la main : terminal ou app de bureau.', groupe: 'Ailleurs seulement' },
    { nom: 'undo', alias: ['rewind'], libelle: 'Revenir en arrière', detail: 'Pas dans l’API d’Hermes. Ici : « Bifurquer » ou une nouvelle séance.', groupe: 'Ailleurs seulement' },
    { nom: 'personality', libelle: 'Personnalité', detail: 'La voix de Merlin se règle dans SOUL.md (Mémoire).', groupe: 'Ailleurs seulement' },
    { nom: 'yolo', alias: ['approvals'], libelle: 'Mode d’approbation', detail: 'Réglage global d’Hermes (terminal). Ici, tu réponds à chaque demande.', groupe: 'Ailleurs seulement' },
    { nom: 'queue', alias: ['q', 'bg', 'btw'], libelle: 'File, arrière-plan, aparté', detail: 'Terminal ou app de bureau.', groupe: 'Ailleurs seulement' },
    { nom: 'goal', alias: ['loop', 'cron'], libelle: 'Objectifs et tâches récurrentes', detail: 'Terminal ou app de bureau (ou demande-le à Merlin).', groupe: 'Ailleurs seulement' },
    { nom: 'voice', libelle: 'Mode vocal', detail: 'Dans l’Atelier : le bouton « conversation » de la zone de saisie.', groupe: 'Ailleurs seulement' }
  ];
  let aide = $state(false);

  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = $derived(norm((recherche || filtre).trim()));
  const liste = $derived(
    COMMANDES.filter((c) => (!c.visible || c.visible()) && (!q || [c.nom, ...(c.alias ?? []), c.libelle].some((x) => norm(x).includes(q)) || (aide && norm(c.detail).includes(q))))
  );
  const executables = $derived(liste.filter((c) => c.faire));
  const groupes = $derived([...new Set(liste.map((c) => c.groupe))]);
  $effect(() => {
    void q;
    sel = 0;
  });

  async function lancer(c: Cmd, arg = '') {
    if (!c.faire) return;
    if (c.arg && !arg.trim()) {
      enArg = c;
      valeurArg = '';
      await tick();
      champ?.focus();
      return;
    }
    try {
      const r = await c.faire(arg.trim());
      // une sous-vue reste ouverte ; une action ferme le menu
      if (!['modele', 'raisonnement', 'contexte', 'etat', 'skills', 'outils'].includes(vue) && !aide) onfermer();
      return r;
    } catch (e) {
      toast(`/${c.nom}`, (e as Error).message, 'alerte');
    }
  }

  /** Entrée dans la zone de saisie sur « /nom argument » */
  export function valider(saisie: string) {
    const [, nom, arg = ''] = /^\/(\S*)\s*(.*)$/s.exec(saisie) ?? [];
    const c = COMMANDES.find((x) => x.faire && (!x.visible || x.visible()) && (x.nom === nom || x.alias?.includes(nom))) ?? executables[sel];
    if (c) lancer(c, arg);
  }

  function clavier(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (vue !== 'liste' || enArg || aide) ((vue = 'liste'), (enArg = null), (aide = false));
      else onfermer();
    } else if (vue === 'liste' && !enArg) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        sel = Math.min(sel + 1, executables.length - 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        sel = Math.max(sel - 1, 0);
      } else if (e.key === 'Enter' && executables[sel]) {
        e.preventDefault();
        lancer(executables[sel]);
      }
    }
  }

  // ─── Modèle ───
  let chercheModele = $state('');
  async function choisirModele(modele: string, fournisseur: string) {
    await post('modele', { modele, fournisseur });
    await onaction('actualiser');
    toast('Modèle de la séance', modele || 'celui par défaut de Merlin');
    onfermer();
  }
  const fournisseurs = $derived(
    ((donnees?.providers ?? []) as any[]).map((p) => ({
      ...p,
      models: ((p.models ?? []) as string[]).filter((m) => !chercheModele || norm(m + ' ' + p.name).includes(norm(chercheModele)))
    })).filter((p) => p.models.length)
  );

  // ─── Raisonnement ───
  const EFFORTS: [string, string, string][] = [
    ['', 'Par défaut', 'Le réglage de Merlin'],
    ['none', 'Aucun', 'Réponse directe'],
    ['minimal', 'Minimal', ''],
    ['low', 'Faible', 'Rapide'],
    ['medium', 'Moyen', ''],
    ['high', 'Élevé', 'Plus réfléchi'],
    ['xhigh', 'Très élevé', ''],
    ['max', 'Maximal', ''],
    ['ultra', 'Ultra', 'Le plus lent, le plus profond']
  ];
  async function choisirEffort(effort: string) {
    await post('raisonnement', { effort });
    await onaction('actualiser');
    toast('Raisonnement', EFFORTS.find((x) => x[0] === effort)?.[1] ?? effort);
    onfermer();
  }

  const nombre = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('fr-CA') : '—');
  const dollars = (n: unknown) => (typeof n === 'number' && n > 0 ? `${n.toFixed(n < 0.1 ? 4 : 2)} $` : '—');

  onMount(() => {
    if (avecRecherche) tick().then(() => document.querySelector<HTMLInputElement>('.commandes-menu .cherche')?.focus());
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="commandes-menu carte" role="dialog" aria-label="Commandes" tabindex="-1" onkeydown={clavier}>
  {#if enArg}
    <div class="entete">
      <button class="retour" onclick={() => (enArg = null)} aria-label="Retour">‹</button>
      <strong>/{enArg.nom}</strong> <span class="muet">{enArg.libelle}</span>
    </div>
    <form class="arg" onsubmit={(e) => (e.preventDefault(), enArg && lancer(enArg, valeurArg))}>
      <input bind:this={champ} class="champ" bind:value={valeurArg} placeholder={enArg.arg} enterkeyhint="go" />
      <button class="bouton principal petit" disabled={!valeurArg.trim()}>OK</button>
    </form>
  {:else if vue === 'liste'}
    {#if avecRecherche}
      <input class="champ cherche" bind:value={recherche} placeholder="Chercher une commande… (model, contexte, titre…)" aria-label="Chercher une commande" autocomplete="off" />
    {/if}
    <div class="liste">
      {#each groupes as g}
        <p class="groupe">{g}</p>
        {#each liste.filter((c) => c.groupe === g) as c}
          {@const i = executables.indexOf(c)}
          <button class="cmd" class:sel={i === sel && i >= 0} class:ailleurs={!c.faire} disabled={!c.faire} onclick={() => lancer(c)} onmouseenter={() => i >= 0 && (sel = i)}>
            <span class="nom mono">/{c.nom}{c.arg ? ' …' : ''}</span>
            <span class="txt"><span>{c.libelle}</span>{#if aide || !c.faire}<small>{c.detail}</small>{/if}</span>
          </button>
        {/each}
      {:else}
        <p class="vide">Aucune commande « {recherche || filtre} ».</p>
      {/each}
    </div>
    <p class="pied muet">
      {#if reglages.modele}Modèle : <strong>{reglages.modele}</strong>{:else}Modèle par défaut{/if}
      {#if reglages.raisonnement} · raisonnement <strong>{EFFORTS.find((x) => x[0] === reglages.raisonnement)?.[1]}</strong>{/if}
      · <button class="lien" onclick={() => (aide = !aide)}>{aide ? 'moins de détails' : 'détails'}</button>
    </p>
  {:else}
    <div class="entete">
      <button class="retour" onclick={() => (vue = 'liste')} aria-label="Retour">‹</button>
      <strong>{({ modele: 'Modèle', raisonnement: 'Raisonnement', contexte: 'État et contexte', etat: 'Hermes', skills: 'Skills', outils: 'Outils' } as const)[vue]}</strong>
      <span class="espace"></span>
      <button class="retour" onclick={onfermer} aria-label="Fermer">×</button>
    </div>
    <div class="liste">
      {#if chargement}
        <p class="vide">Je demande à Hermes…</p>
      {:else if donnees?.erreur}
        <p class="vide erreur">{donnees.erreur}</p>
      {:else if vue === 'modele'}
        <input class="champ cherche" bind:value={chercheModele} placeholder="Filtrer les modèles…" autocomplete="off" />
        <button class="cmd" class:actuel={!reglages.modele} onclick={() => choisirModele('', '')}>
          <span class="txt"><span>Par défaut</span><small>{donnees?.model ? `${donnees.model} (${donnees.provider})` : 'celui de la configuration de Merlin'}</small></span>
        </button>
        {#each fournisseurs as f}
          <p class="groupe">{f.name}{f.authenticated === false ? ' · non connecté' : ''}{f.limit ? ' · limite atteinte' : ''}</p>
          {#each f.models as m}
            <button class="cmd" class:actuel={reglages.modele === m && (!reglages.fournisseur || reglages.fournisseur === f.slug)} disabled={f.authenticated === false} onclick={() => choisirModele(m, f.slug)}>
              <span class="txt"><span class="mono">{m}</span>{#if f.capabilities?.[m]}<small>{f.capabilities[m].reasoning ? 'raisonnement' : 'sans raisonnement'}{f.capabilities[m].fast ? ' · mode rapide' : ''}{f.pricing?.[m]?.input ? ` · ${f.pricing[m].input} / ${f.pricing[m].output}` : ''}</small>{/if}</span>
            </button>
          {/each}
        {/each}
      {:else if vue === 'raisonnement'}
        {#each EFFORTS as [v, l, d]}
          <button class="cmd" class:actuel={(reglages.raisonnement ?? '') === v} onclick={() => choisirEffort(v)}>
            <span class="txt"><span>{l}</span>{#if d}<small>{d}</small>{/if}</span>
          </button>
        {/each}
      {:else if vue === 'contexte' && donnees}
        {@const s = donnees.session}
        <dl class="infos">
          <dt>Modèle</dt><dd class="mono">{donnees.reglages.modele ?? s?.model ?? donnees.local.dernierModele ?? 'par défaut'}</dd>
          <dt>Raisonnement</dt><dd>{EFFORTS.find((x) => x[0] === (donnees.reglages.raisonnement ?? ''))?.[1]}</dd>
          <dt>Messages</dt><dd>{nombre(s?.message_count ?? donnees.local.messages)}</dd>
          <dt>Jetons lus</dt><dd>{nombre(s?.input_tokens ?? donnees.local.entree)}{s?.cache_read_tokens ? ` (dont ${nombre(s.cache_read_tokens)} en cache)` : ''}</dd>
          <dt>Jetons écrits</dt><dd>{nombre(s?.output_tokens ?? donnees.local.sortie)}{s?.reasoning_tokens ? ` (dont ${nombre(s.reasoning_tokens)} de réflexion)` : ''}</dd>
          <dt>Coût estimé</dt><dd>{dollars(s?.estimated_cost_usd ?? s?.actual_cost_usd ?? donnees.local.cout)}</dd>
          <dt>Outils lancés</dt><dd>{nombre(s?.tool_call_count)}</dd>
          <dt>Session Hermes</dt><dd class="mono petit">{donnees.sessionId ?? 'pas encore créée'}</dd>
        </dl>
        {#if donnees.probleme}<p class="vide erreur">Hermes : {donnees.probleme}</p>{/if}
      {:else if vue === 'etat' && donnees}
        <dl class="infos">
          {#each Object.entries(donnees).filter(([, v]) => typeof v !== 'object') as [k, v]}<dt>{k}</dt><dd class="mono">{v}</dd>{/each}
        </dl>
        {#if donnees.platforms}<p class="groupe">Plateformes</p><dl class="infos">{#each Object.entries(donnees.platforms) as [k, v]}<dt>{k}</dt><dd class="mono">{typeof v === 'object' ? JSON.stringify(v) : v}</dd>{/each}</dl>{/if}
      {:else if vue === 'skills'}
        {#each donnees?.data ?? donnees?.skills ?? [] as sk}
          <button class="cmd" onclick={() => (onaction('remplir', `Utilise le skill ${sk.name ?? sk} : `), onfermer())}>
            <span class="txt"><span class="mono">{sk.name ?? sk}</span>{#if sk.description}<small>{sk.description}</small>{/if}</span>
          </button>
        {/each}
      {:else if vue === 'outils'}
        {#each donnees?.data ?? donnees?.toolsets ?? [] as o}
          <div class="cmd statique" class:ailleurs={o.enabled === false}>
            <span class="txt"><span class="mono">{o.name ?? o}{o.enabled === false ? ' (désactivé)' : ''}</span>{#if o.description}<small>{o.description}</small>{/if}</span>
          </div>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .commandes-menu {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(100% + 0.4rem);
    z-index: 30;
    display: flex;
    flex-direction: column;
    max-height: min(62vh, 560px);
    overflow: hidden;
    background: var(--surface);
    box-shadow: var(--ombre-forte);
    animation: monte 0.16s ease-out;
  }
  .cherche {
    margin: 0.5rem 0.5rem 0.2rem;
    width: auto;
    padding: 0.45em 0.7em;
  }
  .liste {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.2rem 0.35rem 0.5rem;
    display: flex;
    flex-direction: column;
  }
  .groupe {
    margin: 0.6rem 0.5rem 0.2rem;
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--encre-3);
  }
  .cmd {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    width: 100%;
    text-align: left;
    padding: 0.45rem 0.6rem;
    border: none;
    border-radius: var(--r-petit);
    background: none;
    color: var(--encre);
    cursor: pointer;
  }
  .cmd.sel,
  .cmd:hover:not(:disabled) {
    background: var(--accent-doux);
  }
  .cmd.actuel {
    box-shadow: inset 3px 0 0 var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .cmd.ailleurs,
  .cmd:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .cmd.statique {
    cursor: default;
  }
  .nom {
    flex: 0 0 7.5rem;
    color: var(--accent-encre);
    font-size: 0.82rem;
  }
  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }
  .txt small {
    color: var(--encre-3);
    font-size: 0.8rem;
  }
  .entete {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.6rem;
    border-bottom: 1px solid var(--bord);
  }
  .retour {
    border: none;
    background: none;
    font-size: 1.4rem;
    line-height: 1;
    color: var(--encre-2);
    cursor: pointer;
    padding: 0 0.35rem;
    min-width: 2rem;
    min-height: 2rem;
  }
  .arg {
    display: flex;
    gap: 0.4rem;
    padding: 0.6rem;
  }
  .pied {
    margin: 0;
    padding: 0.4rem 0.8rem;
    border-top: 1px solid var(--bord);
    font-size: 0.8rem;
  }
  .lien {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent-encre);
    cursor: pointer;
    font-size: inherit;
    text-decoration: underline;
  }
  .infos {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.35rem 1rem;
    margin: 0.4rem 0.6rem;
    font-size: 0.92rem;
  }
  .infos dt {
    color: var(--encre-3);
  }
  .infos dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .petit {
    font-size: 0.78rem;
  }
  .vide {
    padding: 1rem;
    font-style: italic;
    color: var(--encre-3);
  }
  .erreur {
    color: var(--danger);
  }
  @media (max-width: 860px) {
    .commandes-menu {
      max-height: min(52dvh, 480px);
    }
    .nom {
      flex-basis: 6rem;
    }
    .cmd {
      padding: 0.6rem;
    }
  }
</style>
