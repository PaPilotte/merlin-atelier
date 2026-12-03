import { error, json } from '@sveltejs/kit';
import { listeVoix, voixChoisie, voixDisponible } from '#lib/server/voix.ts';

export async function GET() {
  if (!voixDisponible()) return json({ disponible: false, defaut: '', choisie: '', voix: [] });
  try {
    const l = await listeVoix();
    return json({ disponible: true, ...l, choisie: voixChoisie() || l.defaut });
  } catch (e) {
    error(502, (e as Error).message);
  }
}
