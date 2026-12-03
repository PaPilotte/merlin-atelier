import { error, json } from '@sveltejs/kit';
import { hermesJson } from '#lib/server/hermes.ts';

// Lectures de la passerelle Hermes pour le menu des commandes (modèles, skills, outils, état).
const routes: Record<string, string> = {
  modeles: '/api/model/options',
  skills: '/v1/skills',
  outils: '/v1/toolsets',
  etat: '/health/detailed',
  capacites: '/v1/capabilities'
};
const cache = new Map<string, { t: number; v: unknown }>();

export async function GET({ params, url }) {
  const chemin = routes[params.quoi];
  if (!chemin) error(404, 'inconnu');
  const frais = url.searchParams.has('rafraichir');
  const c = cache.get(params.quoi);
  if (c && !frais && Date.now() - c.t < 60_000) return json(c.v);
  try {
    const v = await hermesJson(chemin + (frais && params.quoi === 'modeles' ? '?refresh=1' : ''), {}, 20_000);
    cache.set(params.quoi, { t: Date.now(), v });
    return json(v);
  } catch (e) {
    error(502, `Hermes : ${(e as Error).message}`);
  }
}
