import { etat } from '#lib/server/grimoire.ts';

export function load() {
  return { existants: Object.fromEntries(etat().notions.map((n) => [n.slug, n.titre])) };
}
