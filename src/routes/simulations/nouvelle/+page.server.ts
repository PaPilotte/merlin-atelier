import { COMPOSANTS } from '#lib/shared/composants.ts';
import { etat } from '#lib/server/grimoire.ts';

export function load() {
  return { composants: Object.values(COMPOSANTS), notions: etat().notions.map((n) => ({ slug: n.slug, titre: n.titre })) };
}
