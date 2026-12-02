import { error } from '@sveltejs/kit';
import { miniature } from '#lib/server/depot.ts';

export async function GET({ params, url }) {
  const l = Math.min(1600, Math.max(64, Number(url.searchParams.get('l') ?? 480)));
  const b = await miniature(params.id, l).catch(() => null);
  if (!b) error(404, 'Pas une image');
  return new Response(new Uint8Array(b), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=604800' } });
}
