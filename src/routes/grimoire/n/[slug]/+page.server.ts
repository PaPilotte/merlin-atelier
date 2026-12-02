import { etat, lignee, notion, voisinage } from '#lib/server/grimoire.ts';
import { appliquerResultat, slugifier } from '#lib/server/grimoire-parse.ts';
import { listerSimulations } from '#lib/server/simulations.ts';
import { aujourdhui } from '#lib/server/config.ts';

export function load({ params }) {
  const n = notion(params.slug);
  const existants = Object.fromEntries(etat().notions.map((x) => [x.slug, x.titre]));
  if (!n) {
    // Notion « fantôme » : mentionnée mais sans note. Qui la mentionne ?
    const mentions = etat().notions.filter((x) => [...x.decouleDe.flat(), ...x.meneA].some((l) => l === params.slug || slugifier(l) === params.slug));
    return { fantome: true as const, slug: params.slug, mentions: mentions.map((m) => ({ slug: m.slug, titre: m.titre })), existants };
  }
  const auj = aujourdhui();
  return {
    fantome: false as const,
    notion: n,
    voisinage: voisinage(n.slug),
    lignee: lignee(n.slug),
    simulations: listerSimulations().filter((s) => s.notions.includes(n.slug)).map((s) => ({ slug: s.slug, titre: s.titre })),
    scenarios: {
      reussie: appliquerResultat(n.forge, 'reussie', auj),
      aidee: appliquerResultat(n.forge, 'aidee', auj),
      ratee: appliquerResultat(n.forge, 'ratee', auj)
    },
    aujourdhui: auj,
    existants
  };
}
