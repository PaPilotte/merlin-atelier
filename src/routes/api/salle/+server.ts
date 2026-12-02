import { json } from '@sveltejs/kit';
import { chercherConversations, creerConversation, listerConversations } from '#lib/server/hermes.ts';

export function GET({ url }) {
  const q = url.searchParams.get('q')?.trim();
  return json(q ? chercherConversations(q.slice(0, 100)) : listerConversations());
}

export async function POST({ request }) {
  const b = await request.json().catch(() => ({}));
  return json({ id: creerConversation(b.titre || 'Nouvelle séance') });
}
