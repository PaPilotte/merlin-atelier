import { listerDepots } from '#lib/server/depot.ts';

export function load() {
  return { depots: listerDepots(300) };
}
