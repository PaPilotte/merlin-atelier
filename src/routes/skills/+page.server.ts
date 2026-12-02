import fs from 'node:fs';
import path from 'node:path';
import { skills } from '#lib/server/memoire.ts';
import { config } from '#lib/server/config.ts';

export function load() {
  // Les idées d'amélioration que Merlin note pour ses propres skills (ajustements.md → « Idées pour mes skills »)
  let idees = '';
  const aj = path.join(config.grimoire, 'ajustements.md');
  if (fs.existsSync(aj)) {
    const m = /^##\s+Idées pour mes skills\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m.exec(fs.readFileSync(aj, 'utf8'));
    idees = (m?.[1] ?? '').trim();
  }
  return { skills: skills().map(({ corps, ...s }) => ({ ...s, lignes: corps.split('\n').length })), idees };
}
