import { error, json } from '@sveltejs/kit';
import { enregistrerSimulation, listerSimulations, lireSimulation, supprimerSimulation } from '#lib/server/simulations.ts';

export function GET({ url }) {
  const slug = url.searchParams.get('slug');
  if (slug) {
    const s = lireSimulation(slug);
    if (!s) error(404, 'Simulation introuvable');
    return json(s);
  }
  return json(listerSimulations().map(({ html, ...s }) => s));
}

export async function POST({ request }) {
  const b = await request.json();
  try {
    return json(await enregistrerSimulation({ ...b, auteur: b.auteur ?? 'pat' }));
  } catch (e) {
    error(400, (e as Error).message);
  }
}

export async function DELETE({ url }) {
  await supprimerSimulation(url.searchParams.get('slug') ?? '');
  return json({ ok: true });
}
