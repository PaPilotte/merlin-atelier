import { error, json } from '@sveltejs/kit';
import { ecrireReglage } from '#lib/server/db.ts';
import { resume } from '#lib/server/grimoire.ts';

// Réglages de l'interface, gardés sur le serveur (mêmes pastilles sur le téléphone et l'ordinateur).
export async function POST({ request }) {
  const b = await request.json().catch(() => ({}));
  // « J'ai vu les notions à forger » : la pastille rouge s'éteint jusqu'à ce qu'une NOUVELLE notion arrive à échéance.
  if (b.duesVues === true) {
    let slugs: string[] = [];
    try {
      slugs = resume().dues.map((n) => n.slug);
    } catch {
      /* grimoire absent */
    }
    ecrireReglage('dues_vues', slugs);
  }
  if (b.pastilleForge !== undefined) {
    if (!['nouvelles', 'toutes', 'aucune'].includes(b.pastilleForge)) error(400, 'pastilleForge : nouvelles | toutes | aucune');
    ecrireReglage('pastille_forge', b.pastilleForge);
  }
  if (b.voix !== undefined) {
    if (typeof b.voix !== 'string' || !/^[\w.-]{0,64}$/.test(b.voix)) error(400, 'voix : identifiant attendu');
    ecrireReglage('voix', b.voix);
  }
  return json({ ok: true });
}
