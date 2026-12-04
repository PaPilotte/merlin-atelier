import { error, json } from '@sveltejs/kit';
import { approuverBrouillon, BrouillonIncomplet } from '#lib/server/grimoire.ts';

export async function POST({ params, request }) {
  const edits = await request.json();
  if (typeof edits.explicationFinale !== 'string') error(400, 'explicationFinale requis (ton explication, pas celle de Merlin)');
  try {
    const n = await approuverBrouillon(params.id, {
      explicationFinale: edits.explicationFinale,
      decouleDe: Array.isArray(edits.decouleDe) ? edits.decouleDe : [],
      meneA: Array.isArray(edits.meneA) ? edits.meneA : [],
      pieges: Array.isArray(edits.pieges) ? edits.pieges : [],
      titre: typeof edits.titre === 'string' && edits.titre.trim() ? edits.titre : undefined
    });
    return json({ slug: n.slug });
  } catch (e) {
    if (e instanceof BrouillonIncomplet) error(400, e.message);
    error(400, (e as Error).message);
  }
}
