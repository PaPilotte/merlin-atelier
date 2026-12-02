import { describe, expect, it } from 'vitest';
import { rendre, lirePensee, lirePosition, lireQcm } from './markdown.ts';

describe('rendu sûr', () => {
  it('échappe le HTML et les liens javascript:', () => {
    const h = rendre('<img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>alert(1)</script>');
    expect(h).not.toMatch(/<img|<script|javascript:/);
  });
  it('wikiliens et fantômes', () => {
    const h = rendre('voir [[morgan]] et [[regle-de-hebb|Hebb]]', { existants: new Set(['morgan']) });
    expect(h).toContain('href="/grimoire/n/morgan"');
    expect(h).toContain('wl fantome');
    expect(h).toContain('>Hebb<');
  });
});

describe('format de Merlin', () => {
  it('pensée', () => {
    expect(lirePensee('B · 70% · je crois que det(A)=0')).toEqual({ reponse: 'B', confiance: 70, pensee: 'je crois que det(A)=0' });
    expect(lirePensee('bonjour')).toBeNull();
    expect(lirePensee('C · parce que la trace vaut 4')).toEqual({ reponse: 'C', confiance: null, pensee: 'parce que la trace vaut 4' });
  });
  it('position', () => {
    expect(lirePosition('📍 2/7 · la droite\n...\n📍 3/7 · **écrasement**')).toEqual({ etape: 3, total: 7, nom: 'écrasement' });
  });
  it('qcm', () => {
    const q = lireQcm('Que vaut det(2I) en 2D ?\n\nA. 2\nB. 4\nC. 0\nD. 1\nE. je ne sais pas');
    expect(q?.map((x) => x.lettre)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(lireQcm('A. seul\nB. deux')).toBeNull();
  });
});

describe('pensée sans lettre', () => {
  it('« ma pensée · 40% »', () => {
    expect(lirePensee('je crois que oui · 40%')).toEqual({ reponse: '', confiance: 40, pensee: 'je crois que oui' });
  });
});
