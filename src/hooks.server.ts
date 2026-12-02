import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { authentifier } from '#lib/server/auth.ts';
import { demarrerInterne } from '#lib/server/interne.ts';
import { etat } from '#lib/server/grimoire.ts';
import { config } from '#lib/server/config.ts';

export const init: ServerInit = async () => {
  demarrerInterne();
  try {
    etat(); // charge le grimoire et démarre la surveillance des fichiers
  } catch (e) {
    console.error('[atelier] grimoire illisible :', (e as Error).message);
  }
  console.log(`[atelier] grimoire : ${config.grimoire} · profil Hermes : ${config.hermesHome} · auth : ${config.authMode}`);
};

export const handle: Handle = async ({ event, resolve }) => {
  const r = await authentifier(event.request);
  if ('erreur' in r) {
    console.warn('[atelier] accès refusé :', r.erreur);
    return new Response(`Accès refusé.\n${r.erreur}`, { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  event.locals.user = r;

  // Anti-CSRF pour les appels JSON : toute écriture doit venir de la page elle-même.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(event.request.method)) {
    const origine = event.request.headers.get('origin');
    if (!origine || origine !== event.url.origin) return new Response('Origine refusée', { status: 403 });
  }

  const reponse = await resolve(event);
  reponse.headers.set('X-Content-Type-Options', 'nosniff');
  reponse.headers.set('Referrer-Policy', 'same-origin');
  if (!reponse.headers.has('X-Frame-Options') && !event.url.pathname.startsWith('/bac-a-sable/'))
    reponse.headers.set('X-Frame-Options', 'SAMEORIGIN');
  return reponse;
};
