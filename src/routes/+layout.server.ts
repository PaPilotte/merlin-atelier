import { resume, listerBrouillons } from '#lib/server/grimoire.ts';
import { lireReglage } from '#lib/server/db.ts';
import { transcriptionDisponible } from '#lib/server/transcription.ts';
import { config } from '#lib/server/config.ts';
import { voixChoisie, voixDisponible } from '#lib/server/voix.ts';

export function load({ locals }) {
  let dues: string[] = [];
  try {
    dues = resume().dues.map((n) => n.slug);
  } catch {
    /* grimoire absent */
  }
  // Pastille du grimoire : par défaut, seulement les notions arrivées à échéance depuis la dernière visite.
  const mode = lireReglage<'nouvelles' | 'toutes' | 'aucune'>('pastille_forge', 'nouvelles');
  const vues = new Set(lireReglage<string[]>('dues_vues', []));
  const pastille = mode === 'aucune' ? 0 : mode === 'toutes' ? dues.length : dues.filter((s) => !vues.has(s)).length;
  let brouillonsAttente = 0;
  try {
    brouillonsAttente = listerBrouillons('attente').length;
  } catch {
    /* grimoire absent */
  }
  return {
    utilisateur: locals.user?.email ?? '',
    prenom: config.prenom,
    dues: dues.length,
    pastilleForge: pastille,
    brouillonsAttente,
    modePastille: mode,
    dicteeServeur: transcriptionDisponible(),
    /** synthèse vocale locale (sinon : voix du navigateur en mode conversation) */
    voixServeur: voixDisponible(),
    voix: voixChoisie()
  };
}
