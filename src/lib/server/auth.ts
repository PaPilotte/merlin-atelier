// Authentification derrière Cloudflare Tunnel.
// 1) Cloudflare Access bloque tout visiteur non autorisé AVANT le serveur.
// 2) Ici, on vérifie EN PLUS la signature du jeton Access (défense en profondeur) :
//    même si quelqu'un atteignait le port local ou si Access était mal configuré, rien ne passe.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from './config.ts';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksPour = '';

function cookie(header: string | null, nom: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === nom) return decodeURIComponent(v.join('='));
  }
  return null;
}

export async function authentifier(req: Request): Promise<{ email: string } | { erreur: string }> {
  if (config.authMode === 'none') return { email: 'local' };
  if (!config.cfTeam || !config.cfAud) return { erreur: 'CF_ACCESS_TEAM_DOMAIN et CF_ACCESS_AUD doivent être configurés.' };
  const jeton = req.headers.get('cf-access-jwt-assertion') ?? cookie(req.headers.get('cookie'), 'CF_Authorization');
  if (!jeton) return { erreur: 'Aucun jeton Cloudflare Access.' };
  if (!jwks || jwksPour !== config.cfTeam) {
    jwks = createRemoteJWKSet(new URL(`https://${config.cfTeam}/cdn-cgi/access/certs`));
    jwksPour = config.cfTeam;
  }
  return verifierJeton(jeton, jwks, config.cfTeam, config.cfAud, config.emailsAutorises);
}

/** Vérification pure (testable) : signature, émetteur, audience, expiration, liste de courriels. */
export async function verifierJeton(
  jeton: string,
  cles: Parameters<typeof jwtVerify>[1],
  equipe: string,
  aud: string,
  autorises: string[]
): Promise<{ email: string } | { erreur: string }> {
  try {
    const { payload } = await jwtVerify(jeton, cles as never, { issuer: `https://${equipe}`, audience: aud });
    const email = String(payload.email ?? '').toLowerCase();
    if (autorises.length && !autorises.includes(email)) return { erreur: `Courriel non autorisé : ${email || '(aucun)'}` };
    return { email: email || 'service-token' };
  } catch (e) {
    return { erreur: `Jeton Access invalide : ${(e as Error).message}` };
  }
}
