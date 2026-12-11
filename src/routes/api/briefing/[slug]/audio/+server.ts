import fs from 'node:fs';
import { Readable } from 'node:stream';
import { error, json } from '@sveltejs/kit';
import { audioPret, enPreparation, preparerAudio, slugValide, voixValide } from '#lib/server/briefing.ts';
import { voixChoisie } from '#lib/server/voix.ts';

function choisirVoix(url: URL) {
  const v = url.searchParams.get('voix') || voixChoisie() || 'javert';
  if (!voixValide(v)) error(400, 'voix : identifiant attendu');
  return v;
}

// GET : le mp3, avec les requêtes « Range » (iPhone en exige pour lire et avancer dans un fichier audio).
export function GET({ params, url, request }) {
  if (!slugValide(params.slug)) error(400, 'Briefing invalide');
  const voix = choisirVoix(url);
  const a = audioPret(params.slug, voix);
  if (!a) error(404, enPreparation(params.slug, voix) ? 'Audio en préparation' : 'Audio pas encore prêt');
  const entetes: Record<string, string> = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (m && (m[1] || m[2])) {
    let debut = m[1] ? Number(m[1]) : a.taille - Number(m[2]);
    let fin = m[1] && m[2] ? Number(m[2]) : a.taille - 1;
    fin = Math.min(fin, a.taille - 1);
    debut = Math.max(0, debut);
    if (debut > fin) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${a.taille}` } });
    return new Response(Readable.toWeb(fs.createReadStream(a.chemin, { start: debut, end: fin })) as ReadableStream, {
      status: 206,
      headers: { ...entetes, 'Content-Range': `bytes ${debut}-${fin}/${a.taille}`, 'Content-Length': String(fin - debut + 1) }
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(a.chemin)) as ReadableStream, { headers: { ...entetes, 'Content-Length': String(a.taille) } });
}

// POST : prépare l'audio (synthèse) pour cette voix, puis rend la main. Instantané si déjà prêt.
export async function POST({ params, url }) {
  if (!slugValide(params.slug)) error(400, 'Briefing invalide');
  const voix = choisirVoix(url);
  try {
    await preparerAudio(params.slug, voix);
  } catch (e) {
    error(424, (e as Error).message);
  }
  return json({ ok: true, voix, taille: audioPret(params.slug, voix)?.taille ?? 0 });
}
