import { error } from '@sveltejs/kit';
import fs from 'node:fs';
import { depot } from '#lib/server/depot.ts';
import { dossiers } from '#lib/server/config.ts';

// Sert le fichier original. Jamais en HTML exécutable : type forcé + sandbox CSP.
export function GET({ params, url }) {
  const d = depot(params.id);
  if (!d || !d.chemin.startsWith(dossiers.depot) || !fs.existsSync(d.chemin)) error(404, 'Introuvable');
  const sur = d.genre === 'image' || d.genre === 'pdf' ? d.type : 'text/plain; charset=utf-8';
  const telecharger = url.searchParams.has('telecharger');
  return new Response(fs.readFileSync(d.chemin), {
    headers: {
      'Content-Type': sur,
      // Le lecteur PDF du navigateur refuse les pages « sandbox » : on ne l'applique qu'aux autres genres.
      ...(d.genre === 'pdf' ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'" }),
      'Content-Disposition': `${telecharger ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(d.nom)}`,
      'Cache-Control': 'private, max-age=86400'
    }
  });
}
