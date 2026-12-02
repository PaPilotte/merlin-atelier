import { json } from '@sveltejs/kit';
import { etat, graphe, resume } from '#lib/server/grimoire.ts';

// Données compactes pour le navigateur (graphe, palette, rafraîchissement en direct).
export function GET({ url }) {
  const quoi = url.searchParams.get('quoi');
  if (quoi === 'graphe') return json(graphe());
  if (quoi === 'resume') return json(resume());
  return json(etat().notions.map((n) => ({ slug: n.slug, titre: n.titre, cours: n.cours, forge: n.forge })));
}
