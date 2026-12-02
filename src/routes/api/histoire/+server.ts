import { json } from '@sveltejs/kit';
import { diff, historique, versionA } from '#lib/server/git.ts';
import { relatifValide } from '#lib/server/grimoire.ts';

export async function GET({ url }) {
  const f = relatifValide(url.searchParams.get('f') ?? '');
  const h = url.searchParams.get('h');
  if (h) return json({ contenu: await versionA(f, h), diff: await diff(f, h) });
  return json(await historique(f));
}
