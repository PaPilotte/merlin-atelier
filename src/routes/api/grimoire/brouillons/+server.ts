import { json } from '@sveltejs/kit';
import { listerBrouillons } from '#lib/server/grimoire.ts';
import type { Brouillon } from '#lib/shared/types.ts';

export function GET({ url }) {
  const statut = (url.searchParams.get('statut') ?? 'attente') as Brouillon['statut'];
  return json(listerBrouillons(statut));
}
