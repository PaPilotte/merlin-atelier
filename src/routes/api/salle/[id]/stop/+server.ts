import { json } from '@sveltejs/kit';
import { arreter } from '#lib/server/hermes.ts';

export function POST({ params }) {
  arreter(params.id);
  return json({ ok: true });
}
