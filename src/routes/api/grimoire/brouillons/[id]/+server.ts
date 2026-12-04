import { error, json } from '@sveltejs/kit';
import { brouillon } from '#lib/server/grimoire.ts';

export function GET({ params }) {
  const b = brouillon(params.id);
  if (!b) error(404, 'Brouillon introuvable');
  return json(b);
}
