import { describe, expect, it } from 'vitest';
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from 'jose';
import { verifierJeton } from './auth.ts';

describe('jeton Cloudflare Access', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
  const cles = createLocalJWKSet({ keys: [jwk] });
  const signer = (o: { iss?: string; aud?: string; email?: string; exp?: string } = {}) =>
    new SignJWT({ email: o.email ?? 'pat@exemple.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(o.iss ?? 'https://equipe.cloudflareaccess.com')
      .setAudience(o.aud ?? 'aud123')
      .setIssuedAt()
      .setExpirationTime(o.exp ?? '1h')
      .sign(privateKey);

  it('accepte un jeton valide', async () => {
    expect(await verifierJeton(await signer(), cles, 'equipe.cloudflareaccess.com', 'aud123', [])).toEqual({ email: 'pat@exemple.com' });
  });
  it('refuse une autre audience, un autre émetteur, un jeton expiré', async () => {
    expect(await verifierJeton(await signer({ aud: 'autre' }), cles, 'equipe.cloudflareaccess.com', 'aud123', [])).toHaveProperty('erreur');
    expect(await verifierJeton(await signer({ iss: 'https://pirate.com' }), cles, 'equipe.cloudflareaccess.com', 'aud123', [])).toHaveProperty('erreur');
    expect(await verifierJeton(await signer({ exp: '-1m' }), cles, 'equipe.cloudflareaccess.com', 'aud123', [])).toHaveProperty('erreur');
  });
  it('applique la liste de courriels', async () => {
    expect(await verifierJeton(await signer({ email: 'intrus@x.com' }), cles, 'equipe.cloudflareaccess.com', 'aud123', ['pat@exemple.com'])).toHaveProperty('erreur');
  });
  it('refuse une signature d’une autre clé', async () => {
    const autre = await generateKeyPair('RS256');
    const faux = await new SignJWT({ email: 'pat@exemple.com' }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer('https://equipe.cloudflareaccess.com').setAudience('aud123').setExpirationTime('1h').sign(autre.privateKey);
    expect(await verifierJeton(faux, cles, 'equipe.cloudflareaccess.com', 'aud123', [])).toHaveProperty('erreur');
  });
});
