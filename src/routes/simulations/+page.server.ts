import { listerSimulations } from '#lib/server/simulations.ts';
import { COMPOSANTS } from '#lib/shared/composants.ts';

export function load() {
  return { simulations: listerSimulations().map(({ html, ...s }) => s), composants: Object.values(COMPOSANTS) };
}
