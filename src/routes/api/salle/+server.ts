import { json } from '@sveltejs/kit';
import { creerConversation, listerConversations } from '#lib/server/hermes.ts';

export function GET() {
  return json(listerConversations());
}

export async function POST({ request }) {
  const b = await request.json().catch(() => ({}));
  return json({ id: creerConversation(b.titre || 'Nouvelle séance') });
}
