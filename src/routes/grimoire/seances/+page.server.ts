import { etat } from '#lib/server/grimoire.ts';

export function load() {
  return { seances: etat().seances.map(({ corps, ...s }) => s) };
}
