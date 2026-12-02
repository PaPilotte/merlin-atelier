import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { listerConversations, messages, tourEnCours } from '#lib/server/hermes.ts';
import { etat, resume } from '#lib/server/grimoire.ts';
import type { Conversation } from '#lib/shared/types.ts';

export function load({ params }) {
  const conv = db().prepare('SELECT * FROM conversations WHERE id = ?').get(params.id) as Conversation | undefined;
  if (!conv) error(404, 'Séance introuvable');
  return {
    conversation: conv,
    conversations: listerConversations() as Conversation[],
    messages: messages(params.id),
    enCours: !!tourEnCours(params.id),
    titres: Object.fromEntries(etat().notions.map((n) => [n.slug, n.titre])),
    dues: resume().dues.length
  };
}
