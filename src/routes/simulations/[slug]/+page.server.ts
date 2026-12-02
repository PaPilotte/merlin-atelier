import { error } from '@sveltejs/kit';
import { lireSimulation } from '#lib/server/simulations.ts';
import { etat } from '#lib/server/grimoire.ts';

export function load({ params }) {
  const s = lireSimulation(params.slug);
  if (!s) error(404, 'Simulation introuvable');
  const titres = Object.fromEntries(etat().notions.map((n) => [n.slug, n.titre]));
  return { sim: s, notions: s.notions.map((n) => ({ slug: n, titre: titres[n] ?? n, existe: n in titres })) };
}
