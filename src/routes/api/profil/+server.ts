import { error, json } from '@sveltejs/kit';
import { ecrireProfil, lireProfil } from '#lib/server/memoire.ts';

export async function GET({ url }) {
  try {
    return json(await lireProfil(url.searchParams.get('f') ?? ''));
  } catch (e) {
    error(404, (e as Error).message);
  }
}

export async function PUT({ request }) {
  const { f, contenu, base } = await request.json();
  if (typeof contenu !== 'string') error(400, 'contenu requis');
  try {
    return json({ modifie: await ecrireProfil(f, contenu, base ?? null) });
  } catch (e) {
    const m = (e as Error).message;
    if (m === 'CONFLIT') error(409, 'Le fichier a été modifié entre-temps (probablement par Merlin).');
    error(400, m);
  }
}
