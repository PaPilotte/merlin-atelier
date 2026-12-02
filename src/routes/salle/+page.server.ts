import { redirect } from '@sveltejs/kit';
import { creerConversation } from '#lib/server/hermes.ts';
import { db } from '#lib/server/db.ts';

export function load({ url }) {
  const dire = url.searchParams.get('dire');
  if (url.searchParams.has('nouvelle')) {
    const id = creerConversation();
    const q = new URLSearchParams();
    if (dire) q.set('dire', dire);
    const piece = url.searchParams.get('piece');
    if (piece) q.set('piece', piece);
    redirect(303, `/salle/${id}${q.size ? `?${q}` : ''}`);
  }
  const derniere = db().prepare('SELECT id FROM conversations ORDER BY maj DESC LIMIT 1').get() as { id: string } | undefined;
  redirect(303, `/salle/${derniere?.id ?? creerConversation()}`);
}
