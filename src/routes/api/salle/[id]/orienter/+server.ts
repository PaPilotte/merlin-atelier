import { error, json } from '@sveltejs/kit';
import { orienter } from '#lib/server/hermes.ts';

// Glisser une consigne à Merlin pendant qu'il travaille, sans l'interrompre (/steer).
export async function POST({ params, request }) {
  const b = await request.json().catch(() => ({}));
  const texte = String(b.texte ?? '').trim();
  if (!texte) error(400, 'texte requis');
  try {
    await orienter(params.id, texte.slice(0, 4000));
    return json({ ok: true });
  } catch (e) {
    error((e as { status?: number }).status ?? 500, (e as Error).message);
  }
}
