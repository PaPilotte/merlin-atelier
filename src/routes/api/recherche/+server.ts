import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { etat } from '#lib/server/grimoire.ts';

export function GET({ url }) {
  etat();
  const q = (url.searchParams.get('q') ?? '').trim();
  if (!q) return json([]);
  // Chaque mot devient un préfixe : « valeur prop » trouve « valeurs propres ».
  const fts = q
    .replace(/["'()*:^-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((m) => `"${m}"*`)
    .join(' ');
  if (!fts) return json([]);
  try {
    const r = db()
      .prepare(
        `SELECT genre, ref, titre, snippet(recherche, 3, '«', '»', ' … ', 14) AS extrait
         FROM recherche WHERE recherche MATCH ? ORDER BY bm25(recherche, 0, 0, 6, 1) LIMIT 30`
      )
      .all(fts);
    return json(r);
  } catch {
    return json([]);
  }
}
