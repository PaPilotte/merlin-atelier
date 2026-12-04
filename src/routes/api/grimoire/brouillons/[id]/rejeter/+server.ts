import { error, json } from '@sveltejs/kit';
import { rejeterBrouillon } from '#lib/server/grimoire.ts';

export function POST({ params }) {
  try {
    rejeterBrouillon(params.id);
    return json({ ok: true });
  } catch (e) {
    error(400, (e as Error).message);
  }
}
