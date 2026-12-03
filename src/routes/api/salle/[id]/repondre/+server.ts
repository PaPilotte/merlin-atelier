import { error, json } from '@sveltejs/kit';
import { repondre } from '#lib/server/hermes.ts';

// Pat répond à une demande de Merlin pendant un tour : approbation d'une commande ou question.
export async function POST({ params, request }) {
  const b = await request.json().catch(() => ({}));
  if (typeof b.id !== 'string' || typeof b.reponse !== 'string' || !b.reponse.trim()) error(400, 'id et reponse requis');
  try {
    await repondre(params.id, b.id, b.reponse.trim().slice(0, 4000));
    return json({ ok: true });
  } catch (e) {
    error((e as { status?: number }).status ?? 500, (e as Error).message);
  }
}
