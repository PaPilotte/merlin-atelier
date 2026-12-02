import { error, json } from '@sveltejs/kit';
import { lignee, notion, voisinage } from '#lib/server/grimoire.ts';
import { listerSimulations } from '#lib/server/simulations.ts';

export function GET({ params }) {
  const n = notion(params.slug);
  if (!n) error(404, 'Notion introuvable');
  const sims = listerSimulations()
    .filter((s) => s.notions.includes(n.slug))
    .map((s) => ({ slug: s.slug, titre: s.titre }));
  return json({ notion: n, voisinage: voisinage(n.slug), lignee: lignee(n.slug), simulations: sims });
}
