// Pont vers la passerelle Hermes du profil merlin (API Responses, conversations nommées, streaming).
// Chaque conversation de la Salle d'étude = une conversation Hermes « atelier-<id> » = une session Hermes.
// Le tour tourne côté serveur, indépendamment du navigateur : si le téléphone se verrouille,
// la réponse de Merlin est quand même reçue et enregistrée.
import { config } from './config.ts';
import { db } from './db.ts';
import { depot, imagePourModele, marquerLu } from './depot.ts';
import type { Cible, ExtrasMessage, MessageChat, QcmChat } from '#lib/shared/types.ts';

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
  | { t: 'fin'; statut: MessageChat['statut']; message: number }
  | { t: 'erreur'; message: string };

interface Tour {
  conversation: string;
  trames: Trame[];
  abonnes: Set<(t: Trame) => void>;
  controle: AbortController;
  fini: boolean;
  debut: number;
  extras: ExtrasMessage;
  pousser?: (t: Trame) => void;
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
  tours.get(conversation)?.controle.abort();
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
      throw Object.assign(new Error(`Hermes ne répond pas (${(e as Error).message}) : rien n'a été effacé.`), { status: 502 });
    });
    // 404 : déjà effacé chez Hermes (une session emporte ses sessions dérivées).
    if (!rep.ok && rep.status !== 404)
      throw Object.assign(new Error(`Hermes a refusé l'effacement (${rep.status}) : rien n'a été effacé. ${(await rep.text().catch(() => '')).slice(0, 200)}`), {
        status: 502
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
  contenu.push({ type: 'input_text', text: lignes });
  for (const p of pieces) {
    if (p.genre === 'image') {
      const url = await imagePourModele(p.id);
      if (url) contenu.push({ type: 'input_image', image_url: url });
    }
    marquerLu(p.id);
  }

  const tour: Tour = { conversation, trames: [], abonnes: new Set(), controle: new AbortController(), fini: false, debut: Date.now(), extras: {} };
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

async function executer(tour: Tour, contenu: Record<string, unknown>[], pousser: (t: Trame) => void) {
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

  const id = Number(
    db()
      .prepare('INSERT INTO messages (conversation, role, contenu, outils, cree, statut, extras) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(tour.conversation, 'assistant', texte, JSON.stringify(outils), new Date().toISOString(), statut, JSON.stringify(tour.extras)).lastInsertRowid
  );
  db().prepare('UPDATE conversations SET maj = ? WHERE id = ?').run(new Date().toISOString(), tour.conversation);
  tour.fini = true;
  pousser({ t: 'fin', statut, message: id });
  tour.abonnes.clear();
  // on garde les trames quelques minutes pour un navigateur qui se reconnecte
  setTimeout(() => tours.get(tour.conversation) === tour && tours.delete(tour.conversation), 5 * 60_000);
}

export async function etatHermes(): Promise<{ ok: boolean; detail: string }> {
  try {
    const r = await fetch(`${config.hermesUrl}/health`, { signal: AbortSignal.timeout(2500) });
    return { ok: r.ok, detail: r.ok ? 'Passerelle joignable' : `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, detail: `Injoignable (${config.hermesUrl}) : ${(e as Error).message}` };
  }
}
