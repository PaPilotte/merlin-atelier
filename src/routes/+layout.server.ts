import { resume } from '#lib/server/grimoire.ts';

export function load({ locals }) {
  let dues = 0;
  try {
    dues = resume().dues.length;
  } catch {
    /* grimoire absent */
  }
  return { utilisateur: locals.user?.email ?? '', dues };
}
