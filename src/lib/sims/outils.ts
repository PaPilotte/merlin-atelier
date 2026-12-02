// Petits utilitaires communs aux simulations.
export function graduations(min: number, max: number, n = 6): number[] {
  const brut = (max - min) / n;
  const p = Math.pow(10, Math.floor(Math.log10(brut)));
  const pas = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= brut) ?? brut;
  const out: number[] = [];
  for (let v = Math.ceil(min / pas) * pas; v <= max + 1e-9; v += pas) out.push(Math.round(v / pas) * pas);
  return out;
}

export function fmt(v: number, chiffres = 3): string {
  if (!isFinite(v)) return '∞';
  const r = Number(v.toPrecision(chiffres));
  return String(r).replace('-', '−');
}

export interface Curseur {
  min: number;
  max: number;
  pas?: number;
  valeur: number;
}

export function lireCurseurs(p: unknown): Record<string, Curseur> {
  const out: Record<string, Curseur> = {};
  if (!p || typeof p !== 'object') return out;
  for (const [k, v] of Object.entries(p as Record<string, any>)) {
    const min = Number(v?.min ?? 0);
    const max = Number(v?.max ?? 1);
    out[k] = { min, max, pas: Number(v?.pas ?? v?.step ?? (max - min) / 100), valeur: Number(v?.valeur ?? v?.value ?? (min + max) / 2) };
  }
  return out;
}

export const PALETTE = ['var(--accent)', 'var(--f-fragile)', 'var(--f-solide)', 'var(--or)', 'var(--f-maitrisee)', 'var(--f-neuve)'];
