import fs from 'node:fs';
import path from 'node:path';
import { fichiersMemoire } from '#lib/server/memoire.ts';
import { config } from '#lib/server/config.ts';
import { etat } from '#lib/server/grimoire.ts';

export function load() {
  const grimoire = ['apprenti.md', 'ajustements.md'].filter((f) => fs.existsSync(path.join(config.grimoire, f)));
  return {
    grimoire,
    profil: fichiersMemoire(),
    titres: Object.fromEntries(etat().notions.map((n) => [n.slug, n.titre]))
  };
}
