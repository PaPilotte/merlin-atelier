import { json } from '@sveltejs/kit';
import fs from 'node:fs';
import { config } from '#lib/server/config.ts';
import { etatHermes } from '#lib/server/hermes.ts';
import { estDepotGit } from '#lib/server/git.ts';

export async function GET() {
  return json({
    hermes: await etatHermes(),
    grimoire: { chemin: config.grimoire, existe: fs.existsSync(config.grimoire), git: estDepotGit() },
    profil: { chemin: config.hermesHome, existe: fs.existsSync(config.hermesHome) },
    pontMcp: { port: config.internalPort, actif: config.internalToken.length >= 16 }
  });
}
