import { resume } from '#lib/server/grimoire.ts';
import { db } from '#lib/server/db.ts';
import { etatHermes } from '#lib/server/hermes.ts';
import { listerDepots } from '#lib/server/depot.ts';
import { listerSimulations } from '#lib/server/simulations.ts';
import { listerBriefings } from '#lib/server/briefing.ts';

export async function load() {
  return {
    resume: resume(),
    // le briefing du jour d'abord, puis les précédents ; les essais seulement s'il n'y a rien d'autre
    briefings: (() => {
      const tous = listerBriefings();
      const vrais = tous.filter((b) => !b.essai).slice(0, 4);
      return vrais.length ? vrais : tous.slice(0, 2);
    })(),
    notifications: db().prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 12').all() as {
      id: number; titre: string; message: string; niveau: string; cree: string; lue: number;
    }[],
    conversations: db().prepare('SELECT * FROM conversations ORDER BY maj DESC LIMIT 4').all() as { id: string; titre: string; maj: string }[],
    depotsNonLus: listerDepots(50).filter((d) => !d.lu).length,
    simulations: listerSimulations().slice(0, 4).map(({ html, ...s }) => s),
    hermes: await etatHermes()
  };
}
