import { carte } from '#lib/server/grimoire.ts';

export function load() {
  return { carte: carte() };
}
