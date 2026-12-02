import { etat } from '#lib/server/grimoire.ts';
import { aujourdhui } from '#lib/server/config.ts';

export function load() {
  return {
    aujourdhui: aujourdhui(),
    notions: etat().notions.map((n) => ({
      slug: n.slug,
      titre: n.titre,
      cours: n.cours || 'Sans cours',
      forge: n.forge,
      type: n.type,
      prochaineForge: n.prochaineForge,
      derniereForge: n.derniereForge,
      pieges: n.pieges.length,
      liens: n.decouleDe.flat().length + n.meneA.length,
      modifie: n.modifie
    }))
  };
}
