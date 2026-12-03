import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { arreter, creerConversation, hermes, hermesJson, tourEnCours } from '#lib/server/hermes.ts';

// Commandes de la séance qui passent par Hermes : /model, /reasoning, /title, /branch, /quit, /stop.
const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];

export async function POST({ params, request }) {
  const b = await request.json().catch(() => ({}));
  const d = db();
  const conv = d.prepare('SELECT * FROM conversations WHERE id = ?').get(params.id) as Record<string, any> | undefined;
  if (!conv) error(404, 'Séance inconnue');
  const sid: string | null = conv.session_hermes ?? null;
  const prudent = async (f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      error(424, `Hermes : ${(e as Error).message}`);
    }
  };

  switch (b.nom) {
    case 'modele': {
      // modèle de la séance (envoyé à chaque tour) ; vide = celui par défaut de Merlin
      const modele = typeof b.modele === 'string' && b.modele.trim() ? b.modele.trim().slice(0, 200) : null;
      const fournisseur = modele && typeof b.fournisseur === 'string' && b.fournisseur.trim() ? b.fournisseur.trim().slice(0, 100) : null;
      d.prepare('UPDATE conversations SET modele = ?, fournisseur = ? WHERE id = ?').run(modele, fournisseur, params.id);
      return json({ ok: true, modele, fournisseur });
    }
    case 'raisonnement': {
      const effort = typeof b.effort === 'string' && EFFORTS.includes(b.effort) ? b.effort : null;
      d.prepare('UPDATE conversations SET raisonnement = ? WHERE id = ?').run(effort, params.id);
      return json({ ok: true, effort });
    }
    case 'titre': {
      const titre = String(b.titre ?? '').trim().slice(0, 120);
      if (!titre) error(400, 'titre requis');
      d.prepare('UPDATE conversations SET titre = ? WHERE id = ?').run(titre, params.id);
      // le titre chez Hermes doit être unique : un refus ne bloque pas le renommage local
      if (sid) await hermes(`/api/sessions/${encodeURIComponent(sid)}`, { method: 'PATCH', json: { title: `Atelier · ${titre}` } }).catch(() => {});
      return json({ ok: true });
    }
    case 'bifurquer': {
      if (tourEnCours(params.id)) error(409, 'Merlin répond encore : attends la fin du tour.');
      if (!sid) error(409, 'Cette séance n’a pas encore de session Hermes : écris d’abord à Merlin.');
      const id = creerConversation(`${conv.titre} · branche`);
      const fork = `atelier-${id}`;
      await prudent(() => hermesJson(`/api/sessions/${encodeURIComponent(sid)}/fork`, { method: 'POST', json: { id: fork } }));
      d.prepare(
        `INSERT INTO messages (conversation, role, contenu, outils, pieces, cree, statut, extras)
         SELECT ?, role, contenu, outils, pieces, cree, statut, extras FROM messages WHERE conversation = ? ORDER BY id`
      ).run(id, params.id);
      d.prepare('UPDATE conversations SET session_hermes = ?, modele = ?, fournisseur = ?, raisonnement = ? WHERE id = ?').run(
        fork,
        conv.modele,
        conv.fournisseur,
        conv.raisonnement,
        id
      );
      d.prepare("INSERT OR IGNORE INTO hermes_refs VALUES (?, 'session', ?)").run(id, fork);
      return json({ ok: true, id });
    }
    case 'clore': {
      if (tourEnCours(params.id)) arreter(params.id);
      if (sid) await prudent(() => hermesJson(`/api/sessions/${encodeURIComponent(sid)}`, { method: 'PATCH', json: { end_reason: 'user_exit' } }));
      return json({ ok: true });
    }
    case 'arreter':
      arreter(params.id);
      return json({ ok: true });
  }
  error(400, 'commande inconnue');
}
