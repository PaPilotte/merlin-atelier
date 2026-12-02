import { graphe, etat } from '#lib/server/grimoire.ts';

export function load() {
  const g = graphe();
  const cours = [...new Set(etat().notions.map((n) => n.cours || 'Sans cours'))].sort();
  return { graphe: g, cours };
}
