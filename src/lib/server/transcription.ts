// Transcription de la dictée côté serveur. Plus fiable que la reconnaissance vocale des navigateurs
// (absente de Firefox, en panne dans Chromium/Brave, capricieuse sur téléphone) et bien meilleure en français.
// Trois façons, au choix dans .env (la première configurée gagne) :
//  - VOIX_URL : le serveur vocal local de l'Atelier (voix/serveur.py, Parakeet) — recommandé, gratuit
//  - TRANSCRIPTION_URL (+ TRANSCRIPTION_KEY, TRANSCRIPTION_MODEL) : toute API compatible OpenAI
//    (/v1/audio/transcriptions : OpenAI, Groq, un serveur faster-whisper local…)
//  - TRANSCRIPTION_COMMAND : une commande locale qui reçoit le chemin du fichier audio et écrit le texte
//    sur sa sortie (ex. deploy/transcrire.py avec le Python de Hermes, qui a déjà faster-whisper).
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.ts';

export function transcriptionDisponible(): boolean {
  return !!(config.voixUrl || config.transcriptionUrl || config.transcriptionCommande);
}

const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac' };

export async function transcrire(audio: Buffer, type: string): Promise<string> {
  const ext = EXT[type.split(';')[0].trim()] ?? 'webm';
  const base = config.voixUrl || config.transcriptionUrl;
  if (base) {
    const url = /\/audio\/transcriptions$/.test(base) ? base : `${base}/v1/audio/transcriptions`;
    const cle = config.voixUrl ? '' : config.transcriptionKey;
    const fd = new FormData();
    fd.append('file', new Blob([new Uint8Array(audio)], { type: type || 'audio/webm' }), `dictee.${ext}`);
    fd.append('model', config.transcriptionModel);
    fd.append('language', 'fr');
    fd.append('response_format', 'json');
    const r = await fetch(url, {
      method: 'POST',
      body: fd,
      headers: cle ? { Authorization: `Bearer ${cle}` } : {},
      signal: AbortSignal.timeout(120_000)
    });
    if (!r.ok) throw new Error(`Le service de transcription a répondu ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
    const j = (await r.json()) as { text?: string };
    return (j.text ?? '').trim();
  }
  if (config.transcriptionCommande) {
    const fichier = path.join(os.tmpdir(), `atelier-dictee-${crypto.randomBytes(6).toString('hex')}.${ext}`);
    await fs.writeFile(fichier, audio, { mode: 0o600 });
    try {
      const [cmd, ...args] = config.transcriptionCommande.split(/\s+/).filter(Boolean);
      return await new Promise<string>((ok, ko) =>
        execFile(cmd, [...args, fichier], { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 }, (e, sortie, err) =>
          e ? ko(new Error(`La commande de transcription a échoué : ${(err || e.message).slice(-300)}`)) : ok(String(sortie).trim())
        )
      );
    } finally {
      fs.rm(fichier, { force: true }).catch(() => {});
    }
  }
  throw new Error('Aucune transcription configurée sur le serveur (VOIX_URL, TRANSCRIPTION_URL ou TRANSCRIPTION_COMMAND).');
}
