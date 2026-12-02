import { error } from '@sveltejs/kit';
import { etat } from '#lib/server/grimoire.ts';

export function load({ params }) {
  const s = etat().seances.find((x) => x.slug === params.slug);
  if (!s) error(404, 'Séance introuvable');
  return { seance: s, existants: Object.fromEntries(etat().notions.map((n) => [n.slug, n.titre])) };
}
