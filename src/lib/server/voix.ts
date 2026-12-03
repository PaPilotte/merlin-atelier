// Voix de Merlin : relais vers le serveur vocal local (voix/serveur.py), qui n'écoute que sur 127.0.0.1.
// Le navigateur ne le voit jamais directement (CSP connect-src 'self', et l'accès passe par Cloudflare Access).
import { config } from './config.ts';
import { lireReglage } from './db.ts';

export const voixDisponible = () => !!config.voixUrl;
export const voixChoisie = () => lireReglage<string>('voix', '');

export type VoixListee = { id: string; moteur: string; perso: boolean };

export async function listeVoix(): Promise<{ defaut: string; voix: VoixListee[] }> {
  if (!config.voixUrl) return { defaut: '', voix: [] };
  const r = await fetch(`${config.voixUrl}/voix`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Serveur vocal : ${r.status}`);
  return r.json();
}

/** Flux PCM 16 bits mono ; le taux d'échantillonnage est dans l'en-tête X-Taux. */
export async function parler(texte: string, voix: string, signal: AbortSignal): Promise<Response> {
  return fetch(`${config.voixUrl}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: texte, voice: voix || voixChoisie() || undefined, response_format: 'pcm' }),
    signal
  });
}
