// Pont vers la passerelle Hermes du profil merlin (API Responses, conversations nommées, streaming).
// Chaque conversation de la Salle d'étude = une conversation Hermes « atelier-<id> » = une session Hermes.
// Le tour tourne côté serveur, indépendamment du navigateur : si le téléphone se verrouille,
// la réponse de Merlin est quand même reçue et enregistrée.
import { config } from './config.ts';
import { db } from './db.ts';
import { depot, imagePourModele, marquerLu } from './depot.ts';
import type { Cible, Etape, ExtrasMessage, MessageChat, QcmChat } from '#lib/shared/types.ts';

export type Trame =
  | { t: 'debut'; message: number }
  | { t: 'delta'; texte: string }
  | { t: 'commentaire'; texte: string }
  | { t: 'reflexion' }
  | { t: 'outil'; id: string; nom: string; resume: string }
  | { t: 'outil_fin'; id: string }
  | { t: 'qcm'; qcm: QcmChat }
  | { t: 'afficher'; cible: Cible }
  | { t: 'progression'; etape: number; total: number; nom: string }
  | { t: 'etape'; i: number; etape: Etape }
  | { t: 'fin'; statut: MessageChat['statut']; message: number }
  | { t: 'erreur'; message: string };

/** Une demande de Merlin qui attend une réponse de Pat (approbation d'une commande, question) */
interface Controle {
  kind: 'approval' | 'clarify';
  requestId?: string;
  /** mode « authority » d'Hermes : la réponse doit citer la génération d'exécution */
  generation?: number;
  /** vue dans `pending_controls` (mode authority) ou dans le statut du run (mode classique) */
  source: 'flux' | 'controles' | 'statut';
}

interface Tour {
  conversation: string;
  trames: Trame[];
  abonnes: Set<(t: Trame) => void>;
  controle: AbortController;
  fini: boolean;
  debut: number;
  extras: ExtrasMessage;
  pousser?: (t: Trame) => void;
  /** run Hermes en cours (flux de session) : sert aux approbations, questions, orientation, arrêt */
  run?: string;
  controles: Map<string, Controle>;
  /** dernier signe de vie d'Hermes (pour signaler un tour bloqué) */
  signal: number;
  alerteBlocage?: boolean;
}

const g = globalThis as unknown as { __tours?: Map<string, Tour> };
const tours: Map<string, Tour> = (g.__tours ??= new Map());

export function tourEnCours(conversation: string): Tour | undefined {
  const t = tours.get(conversation);
  return t && !t.fini ? t : undefined;
}

export function abonner(conversation: string, f: (t: Trame) => void): (() => void) | null {
  const t = tours.get(conversation);
  if (!t) return null;
  for (const x of t.trames) f(x);
  if (t.fini) return () => {};
  t.abonnes.add(f);
  return () => t.abonnes.delete(f);
}

/**
 * Rattache ce que Merlin montre (outils mcp_atelier_*) au tour de parole en cours dans l'Atelier :
 * le navigateur le reçoit dans le flux de la séance (rejoué à la reconnexion) et il est enregistré
 * avec le message, donc toujours là après un rechargement. Le serveur MCP ne connaît pas la séance :
 * on prend le tour en cours le plus récent. Retourne false si aucun tour n'est en cours.
 */
export function signalerAuTour(t: Extract<Trame, { t: 'qcm' | 'afficher' | 'progression' }>): boolean {
  const actifs = [...tours.values()].filter((x) => !x.fini && x.pousser).sort((a, b) => b.debut - a.debut);
  const tour = actifs[0];
  if (!tour) return false;
  if (t.t === 'qcm') tour.extras.qcm = t.qcm;
  else if (t.t === 'progression') tour.extras.progression = { etape: t.etape, total: t.total, nom: t.nom };
  else {
    const cle = (c: Cible) => (c.genre === 'markdown' ? JSON.stringify(c) : `${c.genre}:${'slug' in c ? c.slug : c.id}`);
    const l = (tour.extras.cibles ??= []);
    const i = l.findIndex((c) => cle(c) === cle(t.cible));
    if (i >= 0) l[i] = t.cible;
    else l.push(t.cible);
  }
  tour.pousser!(t);
  return true;
}

export function arreter(conversation: string) {
  const t = tours.get(conversation);
  if (!t) return;
  // arrêt propre chez Hermes (le tour s'interrompt aussi quand le flux se coupe)
  if (t.run && !t.fini) void hermes(`/v1/runs/${encodeURIComponent(t.run)}/stop`, { method: 'POST', json: {} }, 5_000).catch(() => {});
  t.controle.abort();
}

// Envoyé à chaque tour : à garder court (le détail est dans le skill merlin-atelier, chargé au besoin).
const INSTRUCTIONS =
  "Canal : l'Atelier (interface web de Pat ; Markdown rendu, maths en LaTeX : $…$ en ligne, $$…$$ en bloc). Fais manipuler : mcp_atelier_simulation_creer dès qu'une idée se voit. Outils et conventions : skill merlin-atelier.";

const NOMS_OUTILS: [RegExp, string][] = [
  [/^mcp_moodle_/, 'Moodle'],
  [/^mcp_atelier_/, 'Atelier'],
  [/google|calendar/i, 'Agenda'],
  [/^(terminal|shell|bash|execute)/, 'Commande'],
  [/read_file|file_read|view_file/, 'Lecture'],
  [/write_file|patch|edit_file|file_write/, 'Écriture'],
  [/search_files|grep|find/, 'Recherche'],
  [/^memory/, 'Mémoire'],
  [/skill/, 'Skill'],
  [/web_search|web_extract|browser/, 'Web'],
  [/delegate|subagent/, 'Délégation'],
  [/session_search/, 'Souvenirs']
];

function libelleOutil(nom: string): string {
  for (const [re, l] of NOMS_OUTILS) if (re.test(nom)) return l;
  return nom.replace(/_/g, ' ');
}

function resumeArguments(nom: string, args: string): string {
  let a: Record<string, unknown> = {};
  try {
    a = JSON.parse(args || '{}');
  } catch {
    return '';
  }
  const v = a.command ?? a.path ?? a.file_path ?? a.query ?? a.name ?? a.titre ?? a.slug ?? a.courseId ?? a.action ?? '';
  const brut = typeof v === 'string' ? v : JSON.stringify(v);
  const court = brut.replace(/\/home\/[^/]+\//g, '~/');
  return `${nom.replace(/^mcp_(moodle|atelier)_/, '').replace(/^moodle_/, '')}${court ? ' · ' + court : ''}`.slice(0, 140);
}

// ─── Conversations ────────────────────────────────────────────────────────
export function listerConversations() {
  return db().prepare('SELECT * FROM conversations ORDER BY epinglee DESC, maj DESC LIMIT 200').all();
}

/** Recherche dans les titres et le texte des messages (insensible à la casse pour l'ASCII). */
export function chercherConversations(q: string) {
  const motif = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
  return db()
    .prepare(
      `SELECT c.*, (SELECT substr(m.contenu, max(1, instr(lower(m.contenu), lower(?)) - 40), 120) FROM messages m
         WHERE m.conversation = c.id AND m.contenu LIKE ? ESCAPE '\\' ORDER BY m.id DESC LIMIT 1) AS extrait
       FROM conversations c
       WHERE c.titre LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation = c.id AND m.contenu LIKE ? ESCAPE '\\')
       ORDER BY c.epinglee DESC, c.maj DESC LIMIT 50`
    )
    .all(q, motif, motif, motif);
}

const noter = (conversation: string, genre: 'session' | 'reponse', ref: unknown) => {
  if (typeof ref === 'string' && ref) db().prepare('INSERT OR IGNORE INTO hermes_refs VALUES (?, ?, ?)').run(conversation, genre, ref);
};

/**
 * Efface une séance chez Hermes (sessions et réponses stockées), PUIS dans l'Atelier.
 * Si Hermes refuse ou ne répond pas, rien n'est effacé, pour pouvoir réessayer.
 * Retourne false si l'Atelier ne connaissait aucun identifiant Hermes (séance antérieure à la v0.3).
 */
export async function effacerConversation(conversation: string): Promise<boolean> {
  if (tourEnCours(conversation)) throw Object.assign(new Error('Merlin répond encore dans cette séance : arrête-le d’abord.'), { status: 409 });
  const refs = db().prepare("SELECT genre, ref FROM hermes_refs WHERE conversation = ? ORDER BY genre = 'session' DESC").all(conversation) as {
    genre: string;
    ref: string;
  }[];
  for (const r of refs) {
    const chemin = r.genre === 'session' ? `/api/sessions/${encodeURIComponent(r.ref)}` : `/v1/responses/${encodeURIComponent(r.ref)}`;
    const rep = await fetch(config.hermesUrl + chemin, {
      method: 'DELETE',
      headers: config.hermesKey ? { Authorization: `Bearer ${config.hermesKey}` } : {},
      signal: AbortSignal.timeout(15_000)
    }).catch((e) => {
      throw Object.assign(new Error(`Hermes ne répond pas (${(e as Error).message}) : rien n'a été effacé.`), { status: 424 });
    });
    // 404 : déjà effacé chez Hermes (une session emporte ses sessions dérivées).
    if (!rep.ok && rep.status !== 404)
      throw Object.assign(new Error(`Hermes a refusé l'effacement (${rep.status}) : rien n'a été effacé. ${(await rep.text().catch(() => '')).slice(0, 200)}`), {
        status: 424
      });
  }
  db().prepare('DELETE FROM conversations WHERE id = ?').run(conversation);
  return refs.length > 0;
}

export function creerConversation(titre = 'Nouvelle séance') {
  const id = new Date().toISOString().slice(0, 10) + '-' + Math.random().toString(36).slice(2, 8);
  const maintenant = new Date().toISOString();
  db().prepare('INSERT INTO conversations (id, titre, cree, maj) VALUES (?, ?, ?, ?)').run(id, titre, maintenant, maintenant);
  return id;
}

export function messages(conversation: string): MessageChat[] {
  return (db().prepare('SELECT * FROM messages WHERE conversation = ? ORDER BY id').all(conversation) as Record<string, string>[]).map(
    (r) => ({ ...r, outils: JSON.parse(r.outils), pieces: JSON.parse(r.pieces), extras: JSON.parse(r.extras || '{}') }) as unknown as MessageChat
  );
}

// ─── Un tour de parole ────────────────────────────────────────────────────
// Consigne ajoutée (pour Merlin seulement, pas dans l'historique affiché) quand Pat parle en mode conversation.
const consigneVoix = () =>
  `\n\n[Mode conversation vocale : ${config.prenom} te parle à voix haute et ta réponse est lue par une voix de synthèse. Réponds comme à l’oral : court (2 à 4 phrases), ` +
  'sans tableau, liste, titre, LaTeX ni bloc de code ; écris les nombres et symboles comme on les dit. Une seule question à la fois. ' +
  'Si une formule, un schéma ou une simulation aide, montre-les avec tes outils de l’Atelier et dis simplement « regarde à droite ». La transcription peut contenir des erreurs : devine le sens.]';

export async function envoyer(conversation: string, texte: string, piecesIds: string[], options: { voix?: boolean } = {}): Promise<number> {
  if (tourEnCours(conversation)) throw new Error('Merlin répond déjà dans cette séance.');
  const d = db();
  const conv = d.prepare('SELECT * FROM conversations WHERE id = ?').get(conversation) as { titre: string } | undefined;
  if (!conv) throw new Error('Séance inconnue');

  const pieces = piecesIds.map((id) => depot(id)).filter((p) => !!p);
  const maintenant = new Date().toISOString();
  const idUser = Number(
    d
      .prepare('INSERT INTO messages (conversation, role, contenu, pieces, cree) VALUES (?, ?, ?, ?, ?)')
      .run(conversation, 'user', texte, JSON.stringify(pieces.map((p) => ({ id: p.id, nom: p.nom, genre: p.genre }))), maintenant)
      .lastInsertRowid
  );
  if (conv.titre === 'Nouvelle séance' && texte.trim())
    d.prepare('UPDATE conversations SET titre = ? WHERE id = ?').run(texte.trim().replace(/\s+/g, ' ').slice(0, 64), conversation);
  d.prepare('UPDATE conversations SET maj = ? WHERE id = ?').run(maintenant, conversation);

  // Construction du message pour Hermes : le texte, la liste des pièces jointes (chemins), et les images en clair.
  const contenu: Record<string, unknown>[] = [];
  let lignes = texte;
  if (pieces.length) {
    lignes +=
      '\n\n[Pièces jointes déposées dans l’Atelier]\n' +
      pieces
        .map((p) => {
          const lisible = p.cheminTexte && p.cheminTexte !== p.chemin ? ` — texte extrait : ${p.cheminTexte}` : '';
          const pages = p.pages ? `, ${p.pages} pages` : '';
          return `- ${p.nom} (${p.genre}${pages}) : ${p.chemin}${lisible}${p.note ? ` — note de Pat : ${p.note}` : ''}`;
        })
        .join('\n');
  }
  if (options.voix) lignes += consigneVoix();
  // Pat a retiré ou réécrit un message : Hermes en garde la trace, on dit à Merlin de l'ignorer.
  const note = (d.prepare('SELECT note_hermes FROM conversations WHERE id = ?').get(conversation) as { note_hermes: string | null } | undefined)?.note_hermes;
  if (note) {
    lignes = `[Note de l’Atelier : ${note}]\n\n${lignes}`;
    d.prepare('UPDATE conversations SET note_hermes = NULL WHERE id = ?').run(conversation);
  }
  contenu.push({ type: 'input_text', text: lignes });
  for (const p of pieces) {
    if (p.genre === 'image') {
      const url = await imagePourModele(p.id);
      if (url) contenu.push({ type: 'input_image', image_url: url });
    }
    marquerLu(p.id);
  }

  const tour: Tour = {
    conversation,
    trames: [],
    abonnes: new Set(),
    controle: new AbortController(),
    fini: false,
    debut: Date.now(),
    extras: {},
    controles: new Map(),
    signal: Date.now()
  };
  tours.set(conversation, tour);
  const pousser = (t: Trame) => {
    tour.trames.push(t);
    for (const f of tour.abonnes) f(t);
  };
  tour.pousser = pousser;
  pousser({ t: 'debut', message: idUser });
  void executer(tour, contenu, pousser);
  return idUser;
}

// ─── Appels à la passerelle Hermes ─────────────────────────────────────────
export async function hermes(chemin: string, init: RequestInit & { json?: unknown } = {}, delai = 15_000): Promise<Response> {
  const { json, ...r } = init;
  return fetch(config.hermesUrl + chemin, {
    ...r,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(config.hermesKey ? { Authorization: `Bearer ${config.hermesKey}` } : {}),
      ...((r.headers as Record<string, string>) ?? {})
    },
    body: json !== undefined ? JSON.stringify(json) : r.body,
    signal: r.signal ?? AbortSignal.timeout(delai)
  });
}

export async function hermesJson<T = any>(chemin: string, init: RequestInit & { json?: unknown } = {}, delai?: number): Promise<T> {
  const rep = await hermes(chemin, init, delai);
  const brut = await rep.text();
  let v: any = brut;
  try {
    v = JSON.parse(brut);
  } catch {
    /* corps non JSON */
  }
  if (!rep.ok) {
    const m = v?.error?.message ?? v?.message ?? v?.error ?? (typeof v === 'string' && v ? v.slice(0, 200) : `HTTP ${rep.status}`);
    throw Object.assign(new Error(String(m)), { status: rep.status, corps: v });
  }
  return v as T;
}

/**
 * La session Hermes d'une séance. Une séance déjà commencée garde la sienne (son historique
 * continue) ; sinon on en crée une. null : la passerelle n'a pas l'API de sessions.
 */
async function sessionDe(conversation: string, recreer = false): Promise<string | null> {
  const d = db();
  const c = d.prepare('SELECT session_hermes FROM conversations WHERE id = ?').get(conversation) as { session_hermes: string | null } | undefined;
  if (c?.session_hermes && !recreer) return c.session_hermes;
  let id = recreer
    ? null
    : ((d.prepare("SELECT ref FROM hermes_refs WHERE conversation = ? AND genre = 'session' LIMIT 1").get(conversation) as { ref: string } | undefined)?.ref ?? null);
  if (!id) {
    for (const essai of [`atelier-${conversation}`, `atelier-${conversation}-${Date.now().toString(36)}`]) {
      const rep = await hermes('/api/sessions', { method: 'POST', json: { id: essai } });
      if (rep.status === 404 || rep.status === 405) return null;
      if (rep.ok) {
        id = essai;
        break;
      }
      const corps = await rep.text().catch(() => '');
      if (rep.status === 409 && !/deleted|retired/i.test(corps)) {
        id = essai; // existe déjà : on la reprend
        break;
      }
      if (rep.status !== 409) throw new Error(`Hermes refuse de créer la session (${rep.status}) : ${corps.slice(0, 200)}`);
    }
    if (!id) throw new Error('Hermes refuse de créer la session.');
  }
  d.prepare('UPDATE conversations SET session_hermes = ? WHERE id = ?').run(id, conversation);
  noter(conversation, 'session', id);
  return id;
}

/** Ajoute (ou remplace, si `i` est donné) une étape du déroulé et la pousse au navigateur. */
function etape(tour: Tour, e: Etape, i?: number): number {
  const l = (tour.extras.deroule ??= []);
  if (i === undefined) i = l.push(e) - 1;
  else l[i] = e;
  tour.pousser?.({ t: 'etape', i, etape: e });
  return i;
}
const indexEtape = (tour: Tour, id: string) => (tour.extras.deroule ?? []).findIndex((e) => 'id' in e && e.id === id);
const court = (v: unknown, n = 400) => {
  const s = typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v);
  return s.length > n ? s.slice(0, n) + '…' : s;
};

/** Une demande d'approbation (commande sensible) vue dans le flux, le statut du run ou ses contrôles en attente. */
function demandeApprobation(tour: Tour, p: Record<string, any>, ctl: Controle) {
  const id = String(ctl.requestId ?? p.request_id ?? p.prompt_id ?? `${tour.run}:${p.command ?? p.description ?? 'approbation'}`);
  if (tour.controles.has(id)) return;
  tour.controles.set(id, { ...ctl, requestId: ctl.requestId ?? p.request_id ?? p.prompt_id });
  const choix = Array.isArray(p.choices) && p.choices.length ? p.choices.map(String) : ['once', 'session', 'deny'];
  etape(tour, {
    genre: 'approbation',
    id,
    commande: court(p.command ?? p.cmd ?? p.tool_args ?? '', 2000),
    description: court(p.description ?? p.reason ?? p.title ?? '', 800),
    choix,
    etat: 'attente'
  });
}

function demandeQuestion(tour: Tour, p: Record<string, any>, ctl: Controle) {
  const id = String(ctl.requestId ?? p.request_id ?? p.prompt_id ?? p.clarify_id ?? `${tour.run}:q${tour.controles.size}`);
  if (tour.controles.has(id)) return;
  tour.controles.set(id, { ...ctl, requestId: ctl.requestId ?? p.request_id ?? p.prompt_id ?? p.clarify_id });
  const opts = p.choices ?? p.options ?? [];
  etape(tour, {
    genre: 'question',
    id,
    question: court(p.question ?? p.prompt ?? p.text ?? p.message ?? '', 2000),
    options: Array.isArray(opts) ? opts.map((o: any) => String(typeof o === 'object' ? (o.label ?? o.text ?? o.value ?? JSON.stringify(o)) : o)) : [],
    etat: 'attente'
  });
}

/**
 * Pendant un tour, on interroge l'état du run : une approbation ou une question en attente
 * s'affiche même si l'événement du flux n'est pas arrivé, et un tour figé est signalé.
 */
function surveiller(tour: Tour) {
  const tic = async () => {
    if (tour.fini || !tour.run) return;
    try {
      const st = await hermesJson<Record<string, any>>(`/v1/runs/${encodeURIComponent(tour.run)}`, {}, 8_000);
      if (tour.fini) return;
      // mode « authority » : les demandes ouvertes, avec la génération d'exécution à citer
      if (Array.isArray(st.pending_controls)) {
        const ouverts = new Set<string>();
        for (const pc of st.pending_controls) {
          const corps = { ...(pc.payload ?? pc.data ?? pc.request ?? {}), ...pc };
          const ctl: Controle = { kind: pc.kind === 'clarify' ? 'clarify' : 'approval', requestId: String(pc.prompt_id), generation: st.execution_generation, source: 'controles' };
          ouverts.add(String(pc.prompt_id));
          if (pc.kind === 'approval') demandeApprobation(tour, corps, ctl);
          else if (pc.kind === 'clarify') demandeQuestion(tour, corps, ctl);
          const c = tour.controles.get(String(pc.prompt_id));
          if (c) c.generation = st.execution_generation;
        }
        expirer(tour, (id, c) => c.source === 'controles' && !ouverts.has(id));
      }
      // mode classique : l'approbation en attente est dans le statut du run
      if (st.status === 'waiting_for_approval' && st.approval) demandeApprobation(tour, st.approval, { kind: 'approval', requestId: st.approval.request_id, source: 'statut' });
      else expirer(tour, (_id, c) => c.source === 'statut');
      const attente = (tour.extras.deroule ?? []).some((e) => 'etat' in e && e.etat === 'attente');
      if (!attente && !tour.alerteBlocage && Date.now() - tour.signal > 90_000) {
        tour.alerteBlocage = true;
        etape(tour, { genre: 'alerte', texte: `Merlin ne donne plus signe de vie depuis ${Math.round((Date.now() - tour.signal) / 60_000)} min (état chez Hermes : ${st.status ?? 'inconnu'}). Tu peux l’arrêter et réessayer.` });
      }
    } catch {
      /* statut indisponible (ancienne passerelle) : le flux suffit */
    }
    if (!tour.fini) setTimeout(tic, 1_500);
  };
  setTimeout(tic, 1_500);
}

/** Une demande encore « en attente » mais disparue chez Hermes : résolue ailleurs ou expirée. */
function expirer(tour: Tour, critere: (id: string, c: Controle) => boolean) {
  for (const [id, c] of tour.controles) {
    if (!critere(id, c)) continue;
    const i = indexEtape(tour, id);
    const e = tour.extras.deroule?.[i];
    if (e && 'etat' in e && e.etat === 'attente') etape(tour, { ...e, etat: 'expiree' } as Etape, i);
  }
}

/** Pat répond à une demande de Merlin : approbation (once/session/always/deny) ou question. */
export async function repondre(conversation: string, id: string, reponse: string) {
  const tour = tourEnCours(conversation);
  const ctl = tour?.controles.get(id);
  if (!tour?.run || !ctl) throw Object.assign(new Error('Cette demande n’est plus en attente.'), { status: 409 });
  const i = indexEtape(tour, id);
  const e = tour.extras.deroule![i] as Extract<Etape, { genre: 'approbation' | 'question' }>;
  etape(tour, { ...e, etat: 'envoi' } as Etape, i);
  const champ = ctl.kind === 'approval' ? 'choice' : 'answer';
  const chemin = `/v1/runs/${encodeURIComponent(tour.run)}/${ctl.kind === 'approval' ? 'approval' : 'clarify'}`;
  // Deux formats selon le mode d'Hermes : « authority » exige exactement request_id + la génération
  // d'exécution (lue juste avant, elle change si le tour est relancé) ; le mode classique, le choix seul.
  const st = await hermesJson<Record<string, any>>(`/v1/runs/${encodeURIComponent(tour.run)}`).catch(() => null);
  const generation = typeof st?.execution_generation === 'number' ? st.execution_generation : ctl.generation;
  const requestId = ctl.requestId ?? (st?.pending_controls ?? []).find((p: any) => p.kind === ctl.kind)?.prompt_id;
  const authority = { request_id: requestId, execution_generation: generation, [champ]: reponse };
  const classique = { [champ]: reponse, ...(requestId ? { request_id: requestId } : {}) };
  const essais = typeof generation === 'number' && requestId ? [authority, classique] : [classique, ...(requestId ? [authority] : [])];
  let derniere: Error | null = null;
  for (const corps of essais) {
    if (corps === authority && typeof generation !== 'number') continue;
    try {
      await hermesJson(chemin, { method: 'POST', json: corps });
      derniere = null;
      break;
    } catch (err) {
      derniere = err as Error;
      // un refus de format (400) ou d'état (409) : on tente l'autre format ; le reste est définitif
      const s = (err as { status?: number }).status;
      if (s !== 400 && s !== 409 && s !== 422) break;
    }
  }
  if (derniere) {
    etape(tour, { ...e, etat: 'attente' } as Etape, i);
    const corps = (derniere as { corps?: any }).corps;
    const code = corps?.error?.code ?? corps?.code;
    throw Object.assign(new Error(`Hermes refuse la réponse${code ? ` (${code})` : ''} : ${derniere.message}`), { status: 424 });
  }
  tour.signal = Date.now();
  etape(tour, { ...e, reponse, etat: ctl.kind === 'clarify' ? 'repondue' : reponse === 'deny' ? 'refusee' : 'accordee' } as Etape, i);
}

/** Glisser une consigne à Merlin pendant qu'il travaille (comme /steer). */
export async function orienter(conversation: string, texte: string) {
  const tour = tourEnCours(conversation);
  if (!tour?.run) throw Object.assign(new Error('Merlin ne travaille pas en ce moment.'), { status: 409 });
  await hermesJson(`/v1/runs/${encodeURIComponent(tour.run)}/steer`, { method: 'POST', json: { input: texte } }).catch((err) => {
    throw Object.assign(new Error(`Hermes n’a pas pris la consigne : ${(err as Error).message}`), { status: 424 });
  });
  etape(tour, { genre: 'commentaire', texte: `↪ Tu as glissé : « ${texte} »` });
}

async function executer(tour: Tour, contenu: Record<string, unknown>[], pousser: (t: Trame) => void) {
  let sid: string | null = null;
  try {
    sid = await sessionDe(tour.conversation);
  } catch (err) {
    pousser({ t: 'erreur', message: (err as Error).message });
    return terminer(tour, `⚠️ ${(err as Error).message}`, [], 'erreur');
  }
  if (!sid) return executerReponses(tour, contenu, pousser);
  return executerSession(tour, contenu, pousser, sid);
}

// Chemin principal : le flux de session d'Hermes. Il porte tout le travail de l'agent
// (raisonnement, outils, commentaires) et les demandes d'approbation, auxquelles on répond
// par /v1/runs/{run}/approval.
async function executerSession(tour: Tour, contenu: Record<string, unknown>[], pousser: (t: Trame) => void, sid: string, deuxiemeEssai = false) {
  let texte = '';
  const outils: { nom: string; resume: string }[] = [];
  let statut: MessageChat['statut'] = 'ok';
  const reglages = db().prepare('SELECT modele, fournisseur, raisonnement FROM conversations WHERE id = ?').get(tour.conversation) as {
    modele: string | null;
    fournisseur: string | null;
    raisonnement: string | null;
  };
  const corps: Record<string, unknown> = { message: contenu, instructions: INSTRUCTIONS };
  if (reglages?.modele) {
    corps.model = reglages.modele;
    if (reglages.fournisseur) corps.provider = reglages.fournisseur;
  }
  if (reglages?.raisonnement) corps.model_options = { reasoning: reglages.raisonnement === 'none' ? { enabled: false } : { enabled: true, effort: reglages.raisonnement } };

  try {
    const rep = await hermes(`/api/sessions/${encodeURIComponent(sid)}/chat/stream`, {
      method: 'POST',
      json: corps,
      headers: { Accept: 'text/event-stream' },
      signal: tour.controle.signal
    });
    if (rep.status === 404) {
      const corpsErr = await rep.text().catch(() => '');
      // route absente (ancienne passerelle) : ancien chemin ; session disparue chez Hermes : on en recrée une
      if (!/session/i.test(corpsErr)) return executerReponses(tour, contenu, pousser);
      if (!deuxiemeEssai) {
        const neuve = await sessionDe(tour.conversation, true);
        if (neuve) return executerSession(tour, contenu, pousser, neuve, true);
      }
      throw new Error(`Hermes ne trouve pas la session : ${corpsErr.slice(0, 200)}`);
    }
    if (!rep.ok || !rep.body) {
      const c = await rep.text().catch(() => '');
      throw new Error(`Hermes a répondu ${rep.status} ${rep.statusText}${c ? ' : ' + c.slice(0, 300) : ''}`);
    }
    const majSession = (id: unknown) => {
      if (typeof id === 'string' && id && id !== sid) {
        // compression du contexte : Hermes continue dans une nouvelle session
        db().prepare('UPDATE conversations SET session_hermes = ? WHERE id = ?').run(id, tour.conversation);
        noter(tour.conversation, 'session', id);
      }
    };
    majSession(rep.headers.get('x-hermes-session-id'));

    const lecteur = rep.body.pipeThrough(new TextDecoderStream()).getReader();
    let tampon = '';
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += value;
      let fin: number;
      while ((fin = tampon.indexOf('\n\n')) >= 0) {
        const bloc = tampon.slice(0, fin);
        tampon = tampon.slice(fin + 2);
        let nom = 'message';
        const donnees: string[] = [];
        for (const l of bloc.split('\n')) {
          if (l.startsWith('event:')) nom = l.slice(6).trim();
          else if (l.startsWith('data:')) donnees.push(l.slice(5).trimStart());
        }
        if (!donnees.length) continue; // battement de cœur
        let p: Record<string, any>;
        try {
          p = JSON.parse(donnees.join('\n'));
        } catch {
          continue;
        }
        tour.signal = Date.now();
        switch (nom) {
          case 'run.started':
            tour.run = p.run_id;
            tour.extras.modele = p.runtime?.model ?? p.runtime?.requested?.model ?? tour.extras.modele;
            surveiller(tour);
            break;
          case 'assistant.delta':
            texte += p.delta ?? '';
            pousser({ t: 'delta', texte: p.delta ?? '' });
            break;
          case 'assistant.commentary':
            if (!p.already_streamed && p.text?.trim()) etape(tour, { genre: 'commentaire', texte: court(p.text, 2000) });
            break;
          case 'tool.progress': {
            if (p.tool_name !== '_thinking' || !p.delta) break;
            const l = (tour.extras.deroule ??= []);
            const der = l[l.length - 1];
            if (der?.genre === 'pensee') etape(tour, { genre: 'pensee', texte: (der.texte + p.delta).slice(-4000) }, l.length - 1);
            else etape(tour, { genre: 'pensee', texte: String(p.delta) });
            break;
          }
          case 'tool.started': {
            const brut = String(p.tool_name ?? '');
            const o = { nom: libelleOutil(brut), resume: resumeArguments(brut, typeof p.args === 'string' ? p.args : JSON.stringify(p.args ?? {})) || court(p.preview, 140) };
            outils.push(o);
            etape(tour, { genre: 'outil', id: `o${p.seq ?? outils.length}`, brut, ...o, etat: 'encours' });
            break;
          }
          case 'tool.completed':
          case 'tool.failed': {
            const l = tour.extras.deroule ?? [];
            const i = l.findLastIndex((e) => e.genre === 'outil' && e.brut === p.tool_name && e.etat === 'encours');
            if (i >= 0) etape(tour, { ...(l[i] as Extract<Etape, { genre: 'outil' }>), etat: nom === 'tool.failed' ? 'echec' : 'ok', detail: p.preview ? court(p.preview) : undefined }, i);
            break;
          }
          case 'approval.request':
            tour.run ??= p.run_id;
            demandeApprobation(tour, p, { kind: 'approval', requestId: p.request_id, source: 'flux' });
            break;
          case 'clarify.request':
          case 'clarify':
            tour.run ??= p.run_id;
            demandeQuestion(tour, p, { kind: 'clarify', requestId: p.request_id ?? p.clarify_id, source: 'flux' });
            break;
          case 'assistant.completed':
            majSession(p.session_id);
            if (!texte && p.content) {
              texte = String(p.content);
              pousser({ t: 'delta', texte });
            }
            break;
          case 'run.completed':
          case 'run.failed':
          case 'run.cancelled':
            majSession(p.session_id);
            if (p.usage) tour.extras.usage = { entree: p.usage.input_tokens, sortie: p.usage.output_tokens, cache: p.usage.cache_read_tokens, cout: p.usage.estimated_cost_usd ?? p.usage.cost_usd };
            tour.extras.modele = p.runtime?.model ?? tour.extras.modele;
            if (nom === 'run.cancelled' || p.interrupted) statut = 'interrompu';
            else if (nom === 'run.failed') statut = p.partial ? 'incomplet' : 'erreur';
            if (p.error) etape(tour, { genre: 'alerte', texte: court(p.error, 600) });
            break;
          case 'error':
            statut = 'erreur';
            etape(tour, { genre: 'alerte', texte: court(p.message ?? 'Erreur chez Hermes', 600) });
            texte ||= `⚠️ ${p.message ?? 'Le tour a échoué côté Hermes.'}`;
            break;
        }
      }
    }
  } catch (err) {
    if (tour.controle.signal.aborted) statut = 'interrompu';
    else {
      statut = 'erreur';
      const m = (err as Error).message;
      const conseil = /ECONNREFUSED|fetch failed/.test(m + String((err as any).cause ?? ''))
        ? ` La passerelle Hermes ne répond pas sur ${config.hermesUrl}. Est-ce que « merlin gateway » tourne, avec API_SERVER_ENABLED=true ?`
        : '';
      pousser({ t: 'erreur', message: m + conseil });
      texte ||= `⚠️ ${m}${conseil}`;
    }
  }
  expirer(tour, () => true);
  terminer(tour, texte, outils, statut);
}

function terminer(tour: Tour, texte: string, outils: { nom: string; resume: string }[], statut: MessageChat['statut']) {
  const id = Number(
    db()
      .prepare('INSERT INTO messages (conversation, role, contenu, outils, cree, statut, extras) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(tour.conversation, 'assistant', texte, JSON.stringify(outils), new Date().toISOString(), statut, JSON.stringify(tour.extras)).lastInsertRowid
  );
  db().prepare('UPDATE conversations SET maj = ? WHERE id = ?').run(new Date().toISOString(), tour.conversation);
  tour.fini = true;
  tour.pousser?.({ t: 'fin', statut, message: id });
  tour.abonnes.clear();
  // on garde les trames quelques minutes pour un navigateur qui se reconnecte
  setTimeout(() => tours.get(tour.conversation) === tour && tours.delete(tour.conversation), 5 * 60_000);
}

// Ancien chemin (/v1/responses) : sans approbations ni questions. Gardé pour une passerelle
// qui n’aurait pas encore l’API de sessions.
async function executerReponses(tour: Tour, contenu: Record<string, unknown>[], pousser: (t: Trame) => void) {
  let texte = '';
  const outils: { nom: string; resume: string }[] = [];
  let statut: MessageChat['statut'] = 'ok';
  const commentaires = new Set<string>(); // id des items « commentary » (progression intermédiaire)
  const fonctions = new Map<string, { nom: string }>();

  try {
    const rep = await fetch(`${config.hermesUrl}/v1/responses`, {
      method: 'POST',
      signal: tour.controle.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(config.hermesKey ? { Authorization: `Bearer ${config.hermesKey}` } : {})
      },
      body: JSON.stringify({
        model: config.hermesModel,
        conversation: `atelier-${tour.conversation}`,
        instructions: INSTRUCTIONS,
        input: [{ role: 'user', content: contenu }],
        store: true,
        stream: true
      })
    });
    if (!rep.ok || !rep.body) {
      const corps = await rep.text().catch(() => '');
      throw new Error(`Hermes a répondu ${rep.status} ${rep.statusText}${corps ? ' : ' + corps.slice(0, 300) : ''}`);
    }
    noter(tour.conversation, 'session', rep.headers.get('x-hermes-session-id'));

    const lecteur = rep.body.pipeThrough(new TextDecoderStream()).getReader();
    let tampon = '';
    for (;;) {
      const { value, done } = await lecteur.read();
      if (done) break;
      tampon += value;
      let fin: number;
      while ((fin = tampon.indexOf('\n\n')) >= 0) {
        const bloc = tampon.slice(0, fin);
        tampon = tampon.slice(fin + 2);
        const data = bloc
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart())
          .join('\n');
        if (!data || data === '[DONE]') continue;
        let e: Record<string, any>;
        try {
          e = JSON.parse(data);
        } catch {
          continue;
        }
        switch (e.type) {
          case 'response.created':
            noter(tour.conversation, 'reponse', e.response?.id);
            break;
          case 'response.output_item.added': {
            const it = e.item ?? {};
            if (it.type === 'message' && it.phase === 'commentary') commentaires.add(it.id);
            if (it.type === 'function_call') {
              const id = it.call_id ?? it.id ?? String(fonctions.size);
              fonctions.set(id, { nom: it.name });
              const o = { nom: libelleOutil(it.name ?? ''), resume: resumeArguments(it.name ?? '', it.arguments ?? '') };
              pousser({ t: 'outil', id, ...o });
            }
            if (it.type === 'reasoning') pousser({ t: 'reflexion' });
            break;
          }
          case 'response.output_item.done': {
            const it = e.item ?? {};
            if (it.type === 'function_call') {
              const id = it.call_id ?? it.id;
              const o = { nom: libelleOutil(it.name ?? ''), resume: resumeArguments(it.name ?? '', it.arguments ?? '') };
              outils.push(o);
              pousser({ t: 'outil', id, ...o }); // mise à jour avec les arguments complets
            }
            if (it.type === 'function_call_output') pousser({ t: 'outil_fin', id: it.call_id ?? it.id });
            if (it.type === 'message' && it.phase === 'commentary') {
              const t = (it.content ?? []).map((c: any) => c.text ?? '').join('');
              if (t.trim()) pousser({ t: 'commentaire', texte: t });
            }
            break;
          }
          case 'response.output_text.delta':
            if (commentaires.has(e.item_id)) break;
            texte += e.delta ?? '';
            pousser({ t: 'delta', texte: e.delta ?? '' });
            break;
          case 'response.failed':
            statut = 'erreur';
            texte ||= e.response?.error?.message ?? 'Le tour a échoué côté Hermes.';
            break;
          case 'response.cancelled':
            statut = 'interrompu';
            break;
          case 'response.incomplete':
            statut = 'incomplet';
            break;
          case 'response.completed':
            noter(tour.conversation, 'reponse', e.response?.id);
            if (!texte) {
              // Certains fournisseurs ne streament pas le texte : on le reprend dans la réponse finale.
              const out = (e.response?.output ?? []) as any[];
              texte = out
                .filter((o) => o.type === 'message' && o.phase !== 'commentary')
                .flatMap((o) => o.content ?? [])
                .map((c: any) => c.text ?? '')
                .join('');
              if (texte) pousser({ t: 'delta', texte });
            }
            if (e.response?.status === 'incomplete') statut = 'incomplet';
            break;
        }
      }
    }
  } catch (err) {
    if (tour.controle.signal.aborted) statut = 'interrompu';
    else {
      statut = 'erreur';
      const m = (err as Error).message;
      const conseil = /ECONNREFUSED|fetch failed/.test(m + String((err as any).cause ?? ''))
        ? ` La passerelle Hermes ne répond pas sur ${config.hermesUrl}. Est-ce que « merlin gateway » tourne, avec API_SERVER_ENABLED=true ?`
        : '';
      pousser({ t: 'erreur', message: m + conseil });
      texte ||= `⚠️ ${m}${conseil}`;
    }
  }

  terminer(tour, texte, outils, statut);
}

export async function etatHermes(): Promise<{ ok: boolean; detail: string }> {
  try {
    const r = await fetch(`${config.hermesUrl}/health`, { signal: AbortSignal.timeout(2500) });
    return { ok: r.ok, detail: r.ok ? 'Passerelle joignable' : `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, detail: `Injoignable (${config.hermesUrl}) : ${(e as Error).message}` };
  }
}
