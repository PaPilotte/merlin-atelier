import { error } from '@sveltejs/kit';
import { parler, voixDisponible } from '#lib/server/voix.ts';

// POST {texte, voix?} → audio PCM s16le en flux (X-Taux : fréquence). Couper la requête arrête la synthèse.
export async function POST({ request }) {
  if (!voixDisponible()) error(501, 'Serveur vocal non configuré (VOIX_URL)');
  const { texte, voix } = await request.json().catch(() => ({}));
  const t = String(texte ?? '').trim().slice(0, 2000);
  if (!t) error(400, 'Rien à dire');
  let r: Response;
  try {
    r = await parler(t, String(voix ?? ''), request.signal);
  } catch (e) {
    if (request.signal.aborted) error(499, 'Annulé');
    error(502, `Le serveur vocal ne répond pas : ${(e as Error).message}`);
  }
  if (!r.ok || !r.body) error(r.status === 400 ? 400 : 502, (await r.text().catch(() => '')).slice(0, 200) || 'Synthèse impossible');
  return new Response(r.body, {
    headers: { 'Content-Type': 'audio/pcm', 'X-Taux': r.headers.get('x-taux') ?? '24000', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' }
  });
}
