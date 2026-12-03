import { error, json } from '@sveltejs/kit';
import { transcrire, transcriptionDisponible } from '#lib/server/transcription.ts';

export async function POST({ request }) {
  if (!transcriptionDisponible()) error(501, 'Transcription non configurée');
  const type = request.headers.get('content-type') ?? 'audio/webm';
  if (!type.startsWith('audio/')) error(400, 'Audio attendu');
  const audio = Buffer.from(await request.arrayBuffer());
  if (audio.length < 800) return json({ texte: '' });
  if (audio.length > 25 * 1024 * 1024) error(413, 'Enregistrement trop long (25 Mo max)');
  try {
    return json({ texte: await transcrire(audio, type) });
  } catch (e) {
    error(502, (e as Error).message);
  }
}
