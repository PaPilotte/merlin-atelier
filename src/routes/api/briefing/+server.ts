import { json } from '@sveltejs/kit';
import { audioPret, listerBriefings } from '#lib/server/briefing.ts';
import { voixChoisie, voixDisponible } from '#lib/server/voix.ts';

// Les briefings audio (texte + état de l'audio pour la voix choisie).
export function GET() {
  const voix = voixChoisie() || 'javert';
  return json({
    voixDisponible: voixDisponible(),
    voix,
    briefings: listerBriefings().map((b) => ({ ...b, audio: !!audioPret(b.slug, voix) }))
  });
}
