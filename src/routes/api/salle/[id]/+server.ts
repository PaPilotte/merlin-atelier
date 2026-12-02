import { error, json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { envoyer, messages, tourEnCours } from '#lib/server/hermes.ts';

export function GET({ params }) {
  const conv = db().prepare('SELECT * FROM conversations WHERE id = ?').get(params.id);
  if (!conv) error(404, 'Séance inconnue');
  return json({ conversation: conv, messages: messages(params.id), enCours: !!tourEnCours(params.id) });
}

export async function POST({ params, request }) {
  const { texte, pieces } = await request.json();
  if (!String(texte ?? '').trim() && !(pieces ?? []).length) error(400, 'Message vide');
  try {
    const id = await envoyer(params.id, String(texte ?? ''), Array.isArray(pieces) ? pieces.map(String) : []);
    return json({ message: id });
  } catch (e) {
    error(409, (e as Error).message);
  }
}

export async function PATCH({ params, request }) {
  const b = await request.json();
  if (typeof b.titre === 'string' && b.titre.trim()) db().prepare('UPDATE conversations SET titre = ? WHERE id = ?').run(b.titre.trim().slice(0, 120), params.id);
  if (typeof b.epinglee === 'boolean') db().prepare('UPDATE conversations SET epinglee = ? WHERE id = ?').run(b.epinglee ? 1 : 0, params.id);
  return json({ ok: true });
}

// Efface l'historique d'affichage de l'Atelier. La session côté Hermes reste dans son historique à lui.
export function DELETE({ params }) {
  db().prepare('DELETE FROM conversations WHERE id = ?').run(params.id);
  return json({ ok: true });
}
