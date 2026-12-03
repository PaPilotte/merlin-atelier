// Lecture directe de process.env : en production, « node --env-file=.env » (ou systemd EnvironmentFile) les fournit.
const env = process.env;
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

function chemin(v: string | undefined, defaut: string): string {
  const brut = (v && v.trim()) || defaut;
  return path.resolve(brut.replace(/^~(?=\/|$)/, os.homedir()));
}

function hermesHomeParDefaut(): string {
  const candidats = [path.join(os.homedir(), '.hermes/profiles/merlin'), path.join(os.homedir(), 'merlin')];
  // Un vrai profil Hermes contient config.yaml (~/merlin, le dossier source du zip, n'en a pas).
  return candidats.find((c) => fs.existsSync(path.join(c, 'config.yaml'))) ?? candidats[1];
}

export const config = {
  get grimoire() {
    return chemin(env.GRIMOIRE_DIR, '~/grimoire');
  },
  get hermesHome() {
    return chemin(env.HERMES_HOME, hermesHomeParDefaut());
  },
  get data() {
    return chemin(env.ATELIER_DATA_DIR, '~/.local/share/merlin-atelier');
  },
  get hermesUrl() {
    return (env.HERMES_API_URL || 'http://127.0.0.1:8642').replace(/\/+$/, '');
  },
  get hermesKey() {
    return env.HERMES_API_KEY || '';
  },
  get hermesModel() {
    return env.HERMES_MODEL || 'merlin';
  },
  get authMode(): 'cloudflare' | 'none' {
    return env.AUTH_MODE === 'none' ? 'none' : 'cloudflare';
  },
  get cfTeam() {
    return (env.CF_ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  },
  get cfAud() {
    return env.CF_ACCESS_AUD || '';
  },
  get emailsAutorises(): string[] {
    return (env.ALLOWED_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  },
  get origin() {
    return (env.ORIGIN || '').replace(/\/+$/, '');
  },
  get internalPort() {
    return Number(env.INTERNAL_PORT || 8661);
  },
  get internalToken() {
    return env.INTERNAL_TOKEN || '';
  },
  get gitAutocommit() {
    return (env.GIT_AUTOCOMMIT ?? 'true') !== 'false';
  },
  /** Prénom de l'apprenti, pour que l'Atelier s'adresse à lui */
  get prenom() {
    return (env.APPRENTI_PRENOM || 'Pat').trim();
  },
  /** Serveur vocal local (voix/serveur.py : Parakeet + Pocket TTS). Prioritaire sur TRANSCRIPTION_* */
  get voixUrl() {
    return (env.VOIX_URL || '').replace(/\/+$/, '');
  },
  /** Plan B — transcription de la dictée : API compatible OpenAI (/v1/audio/transcriptions)… */
  get transcriptionUrl() {
    return (env.TRANSCRIPTION_URL || '').replace(/\/+$/, '');
  },
  get transcriptionKey() {
    return env.TRANSCRIPTION_KEY || '';
  },
  get transcriptionModel() {
    return env.TRANSCRIPTION_MODEL || 'whisper-1';
  },
  /** … ou une commande locale qui reçoit le chemin du fichier audio et écrit le texte (ex. faster-whisper) */
  get transcriptionCommande() {
    return env.TRANSCRIPTION_COMMAND || '';
  },
  get uploadMax() {
    return Number(env.UPLOAD_MAX_MB || 40) * 1024 * 1024;
  }
};

export const dossiers = {
  get notions() {
    return path.join(config.grimoire, 'notions');
  },
  get seances() {
    return path.join(config.grimoire, 'seances');
  },
  get simulations() {
    return path.join(config.grimoire, 'simulations');
  },
  get depot() {
    return path.join(config.grimoire, 'depot');
  }
};

/** Résout un chemin relatif DANS une racine, en refusant toute évasion (../, liens absolus). */
export function dansRacine(racine: string, relatif: string): string {
  const cible = path.resolve(racine, relatif);
  const r = path.resolve(racine);
  if (cible !== r && !cible.startsWith(r + path.sep)) throw new Error('Chemin hors du dossier autorisé');
  return cible;
}

export function aujourdhui(): string {
  // Date locale du serveur (le serveur est chez Pat, dans son fuseau).
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
