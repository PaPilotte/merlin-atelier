import { error } from '@sveltejs/kit';
import { brouillon, etat } from '#lib/server/grimoire.ts';

export function load({ params }) {
  const b = brouillon(params.id);
  if (!b) error(404, 'Brouillon introuvable (peut-être déjà approuvé ou écarté)');
  const existants = Object.fromEntries(etat().notions.map((x) => [x.slug, x.titre]));
  return { brouillon: b, existants };
}
