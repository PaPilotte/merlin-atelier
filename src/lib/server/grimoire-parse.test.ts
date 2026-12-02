import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { analyserNotion, analyserSeance, analyserAccueil, anomalies, construireGraphe, appliquerResultat } from './grimoire-parse.ts';

const racine = path.resolve('exemple/grimoire');
const notions = fs
  .readdirSync(path.join(racine, 'notions'))
  .filter((f) => !f.startsWith('_'))
  .map((f) => analyserNotion(f.slice(0, -3), `notions/${f}`, fs.readFileSync(path.join(racine, 'notions', f), 'utf8')));

describe('notion', () => {
  const n = notions.find((x) => x.slug === 'inversible-ssi-det-non-nul')!;
  it('lit le frontmatter (dates YAML comprises)', () => {
    expect(n.forge).toBe('fragile');
    expect(n.prochaineForge).toBe('2026-12-02');
    expect(n.cours).toBe('MTH1008');
  });
  it('lit les raisonnements groupés', () => {
    expect(n.decouleDe).toEqual([['definition-inverse', 'determinant-produit'], ['det-nul-ecrase-le-plan']]);
    expect(n.meneA).toEqual(['valeur-propre-annule-det-a-moins-lambda-i']);
  });
  it('lit les pièges datés', () => {
    const d = notions.find((x) => x.slug === 'determinant-produit')!;
    expect(d.pieges).toEqual([{ date: '2026-11-30', contexte: 'forge', texte: 'a écrit det(A+B) = det(A) + det(B).' }]);
  });
  it('ignore le modèle', () => {
    const m = analyserNotion('_modele', '', fs.readFileSync(path.join(racine, 'notions/_modele.md'), 'utf8'));
    expect(m.pieges).toEqual([]);
    expect(m.decouleDe).toEqual([]);
  });
});

describe('graphe', () => {
  const g = construireGraphe(notions, '2026-12-02');
  it('crée une jonction pour « A + B »', () => {
    const j = g.noeuds.find((x) => x.id === '⊕inversible-ssi-det-non-nul#0');
    expect(j?.genre).toBe('jonction');
    expect(g.aretes.filter((a) => a.cible === j!.id).map((a) => a.source).sort()).toEqual(['definition-inverse', 'determinant-produit']);
  });
  it('montre les fantômes', () => {
    expect(g.noeuds.find((x) => x.id === 'regle-de-hebb')?.genre).toBe('fantome');
  });
  it('marque les dues', () => {
    expect(g.noeuds.find((x) => x.id === 'determinant-produit')?.due).toBe(true);
    expect(g.noeuds.find((x) => x.id === 'morgan')?.due).toBe(false);
  });
});

describe('séance, accueil, anomalies', () => {
  it('séance', () => {
    const s = analyserSeance('2026-12-01-valeurs-propres', '', fs.readFileSync(path.join(racine, 'seances/2026-12-01-valeurs-propres.md'), 'utf8'));
    expect(s.date).toBe('2026-12-01');
    expect(s.sujet).toBe('Valeurs propres');
    expect(s.type).toBe('leçon');
    expect(s.notions).toHaveLength(3);
    expect(s.retour).toContain("plus d'images");
  });
  it('accueil', () => {
    const a = analyserAccueil(fs.readFileSync(path.join(racine, 'ACCUEIL.md'), 'utf8'));
    const mth = a.find((x) => x.code === 'MTH1008')!;
    expect(mth.session).toMatch(/Session 1/);
    expect(mth.notions).toContain('definition-inverse');
  });
  it('réciprocité des liens', () => {
    const an = anomalies(notions, [], analyserAccueil(fs.readFileSync(path.join(racine, 'ACCUEIL.md'), 'utf8')), '2026-12-02');
    // vecteur-propre mène à valeur-propre, qui en découle : réciproque, rien à signaler
    expect(an.some((a) => a.slug === 'vecteur-propre-garde-sa-direction' && a.gravite === 'attention')).toBe(false);
    // valeur-propre mène à hopfield, et hopfield en découle : OK ; regle-de-hebb est un fantôme : info
    expect(an.some((a) => a.message.includes('regle-de-hebb') && a.gravite === 'info')).toBe(true);
  });
});

describe('règles de forge', () => {
  it('suit le tableau du skill merlin-grimoire', () => {
    expect(appliquerResultat('neuve', 'reussie', '2026-12-02')).toEqual({ forge: 'fragile', prochaine: '2026-12-05' });
    expect(appliquerResultat('fragile', 'reussie', '2026-12-02')).toEqual({ forge: 'solide', prochaine: '2026-12-09' });
    expect(appliquerResultat('solide', 'reussie', '2026-12-02')).toEqual({ forge: 'maîtrisée', prochaine: '2026-12-23' });
    expect(appliquerResultat('solide', 'aidee', '2026-12-02')).toEqual({ forge: 'solide', prochaine: '2026-12-04' });
    expect(appliquerResultat('maîtrisée', 'ratee', '2026-12-02')).toEqual({ forge: 'fragile', prochaine: '2026-12-03' });
  });
});
