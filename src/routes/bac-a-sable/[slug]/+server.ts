import { error } from '@sveltejs/kit';
import { documentIsole, lireSimulation } from '#lib/server/simulations.ts';

// Simulation HTML libre. Chargée dans <iframe sandbox="allow-scripts"> (origine opaque) :
// le script ne peut ni lire les cookies, ni appeler l'API, ni parler au réseau (CSP).
export function GET({ params }) {
  const s = lireSimulation(params.slug);
  if (!s || s.mode !== 'html') error(404, 'Simulation introuvable');
  return new Response(documentIsole(s.html ?? ''), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com; " +
        "style-src 'unsafe-inline' https://cdn.jsdelivr.net; img-src data: blob:; font-src https://cdn.jsdelivr.net data:; connect-src 'none'; frame-ancestors 'self'",
      'X-Frame-Options': 'SAMEORIGIN',
      'Cache-Control': 'no-store'
    }
  });
}
