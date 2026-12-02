import { error, json } from '@sveltejs/kit';
import { ConflitEcriture, ecrireFichier, lireFichier } from '#lib/server/grimoire.ts';

export async function GET({ url }) {
  try {
    return json(await lireFichier(url.searchParams.get('f') ?? ''));
  } catch (e) {
    error(404, (e as Error).message);
  }
}

export async function PUT({ request }) {
  const { f, contenu, base } = await request.json();
  if (typeof contenu !== 'string') error(400, 'contenu requis');
  try {
    const modifie = await ecrireFichier(f, contenu, base ?? null, `Pat modifie ${f} depuis l'Atelier`);
    return json({ modifie });
  } catch (e) {
    if (e instanceof ConflitEcriture) error(409, e.message);
    error(400, (e as Error).message);
  }
}
