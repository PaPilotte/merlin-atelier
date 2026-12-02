import { error } from '@sveltejs/kit';
import { skills } from '#lib/server/memoire.ts';

export function load({ params }) {
  const tous = skills();
  const s = tous.find((x) => x.rel === params.rel);
  if (!s) error(404, 'Skill introuvable');
  return { skill: s, noms: Object.fromEntries(tous.map((x) => [x.nom, x.rel])) };
}
