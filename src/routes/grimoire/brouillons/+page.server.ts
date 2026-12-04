import { listerBrouillons } from '#lib/server/grimoire.ts';

export function load() {
  return { attente: listerBrouillons('attente'), traites: listerBrouillons('approuve').slice(0, 10) };
}
