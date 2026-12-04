import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';

const run = promisify(execFile);

async function git(args: string[]) {
  const { stdout } = await run('git', ['-C', config.grimoire, ...args], { maxBuffer: 8 * 1024 * 1024 });
  return stdout;
}

export function estDepotGit(): boolean {
  return fs.existsSync(path.join(config.grimoire, '.git'));
}

/** Commit d'un fichier modifié depuis l'Atelier (si le grimoire est un dépôt git). */
export async function commiter(relatif: string, message: string) {
  if (!config.gitAutocommit || !estDepotGit()) return;
  try {
    await git(['add', '--', relatif]);
    await git(['-c', 'user.name=Pat (Atelier)', '-c', 'user.email=atelier@localhost', 'commit', '-m', message, '--', relatif]);
  } catch {
    // rien à commiter, ou git indisponible : on n'empêche jamais l'écriture
  }
}

export interface Version {
  hash: string;
  date: string;
  auteur: string;
  message: string;
}

export async function historique(relatif: string, limite = 30): Promise<Version[]> {
  if (!estDepotGit()) return [];
  try {
    const out = await git(['log', `-n${limite}`, '--follow', '--format=%h%x1f%aI%x1f%an%x1f%s', '--', relatif]);
    return out
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [hash, date, auteur, message] = l.split('\x1f');
        return { hash, date, auteur, message };
      });
  } catch {
    return [];
  }
}

export async function versionA(relatif: string, hash: string): Promise<string | null> {
  if (!/^[0-9a-f]{4,40}$/i.test(hash) || !estDepotGit()) return null;
  try {
    return await git(['show', `${hash}:${relatif}`]);
  } catch {
    return null;
  }
}

export async function diff(relatif: string, hash: string): Promise<string> {
  if (!/^[0-9a-f]{4,40}$/i.test(hash) || !estDepotGit()) return '';
  try {
    return await git(['show', '--format=', '--no-color', hash, '--', relatif]);
  } catch {
    return '';
  }
}

/**
 * Fichiers modifiés sous `sousDossier` qui ne sont PAS passés par `commiter()` (donc encore
 * sales dans l'arbre de travail). `commiter()` s'exécute juste après chaque écriture légitime
 * (ecrireFichier), donc un fichier encore sale quelques centaines de ms plus tard a été modifié
 * autrement (édition directe par Merlin, Obsidian, etc.) — ce n'est qu'un SIGNAL, pas une preuve :
 * Pat édite aussi directement ses .md (Obsidian est un accès supporté), donc on notifie plutôt
 * que d'annuler tout seul.
 */
export async function fichiersNonCommites(sousDossier: string): Promise<string[]> {
  if (!estDepotGit()) return [];
  try {
    const out = await git(['status', '--porcelain', '--', sousDossier]);
    return out
      .split('\n')
      .map((l) => l.slice(3).trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** Activité récente sur tout le grimoire (qui a écrit quoi). */
export async function activite(limite = 20) {
  if (!estDepotGit()) return [];
  try {
    const out = await git(['log', `-n${limite}`, '--name-only', '--format=§%h%x1f%aI%x1f%an%x1f%s']);
    return out
      .split('§')
      .filter((b) => b.trim())
      .map((b) => {
        const [tete, ...fichiers] = b.trim().split('\n');
        const [hash, date, auteur, message] = tete.split('\x1f');
        return { hash, date, auteur, message, fichiers: fichiers.filter(Boolean) };
      });
  } catch {
    return [];
  }
}
