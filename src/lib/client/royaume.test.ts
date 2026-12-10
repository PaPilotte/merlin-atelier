import { describe, expect, it } from 'vitest';
import { analyserDomaine, analyserNotion, construireCarte, nomCourt } from '../server/grimoire-parse.ts';
import { construire, enveloppe, lignee, ouvrirPour, planNiveaux, preparer } from './royaume.ts';

const note = (slug: string, tete: string, corps: string) => analyserNotion(slug, `notions/${slug}.md`, `---\n${tete}\n---\n${corps}`);

const notions = [
  note('a', 'cours: X\ntheme: bas\nforge: fragile\nprochaine_forge: 2026-12-01', '# A : base\n\n## Mène à\n- [[c]]\n'),
  note('b', 'cours: X\ntheme: bas\nforge: solide\nprochaine_forge: 2026-12-20', '# B : autre base\n\n## Mène à\n- [[c]]\n'),
  note('c', 'cours: X\ntheme: haut\nforge: neuve\nprochaine_forge: 2026-12-02', '# C : conclusion\n\n## Découle de\n- [[a]] + [[b]]\n\n## Ne pas confondre avec\n- [[d]] : C parle de A, D de B.\n\n## Pièges vus\n- 2026-12-01 · forge : a mélangé C et D.\n'),
  note('d', 'cours: X\ntheme: haut\nforge: fragile\nprochaine_forge:', '# D\n\n## Découle de\n- [[a]]\n'),
  note('e', 'cours: X', '# E sans thème\n')
];
const yaml = `cours: X
titre: Essai
royaume: Le royaume d'essai
regions:
  - id: socle
    titre: Le socle
themes:
  - id: bas
    region: socle
    titre: En bas
  - id: haut
    region: socle
    titre: En haut
    formule: "$a+b$"
`;
const defs = [analyserDomaine(yaml)!];
const carte = construireCarte(notions, defs, '2026-12-10');
const dom = carte.domaines[0];

describe('carte du royaume', () => {
  it('range les notions dans leurs thèmes, et le reste « à ranger »', () => {
    const t = dom.noeuds.find((n) => n.id === 't:haut')!;
    expect(t.enfants.sort()).toEqual(['c', 'd']);
    expect(dom.aRanger).toEqual(['e']);
    expect(dom.noeuds.find((n) => n.id === 't:a-ranger')?.enfants).toEqual(['e']);
  });
  it('groupe les prémisses en un seul raisonnement et dédoublonne « Mène à » / « Découle de »', () => {
    const rs = dom.raisonnements.map((r) => `${[...r.premisses].sort().join('+')}>${r.conclusion}`).sort();
    expect(rs).toEqual(['a+b>c', 'a>d']);
  });
  it('lit les confusions', () => {
    expect(dom.confusions).toEqual([{ a: 'c', b: 'd', note: 'C parle de A, D de B.' }]);
  });
  it('compte à forger et états', () => {
    expect(dom.dues).toBe(2);
    expect(dom.parEtat).toMatchObject({ fragile: 2, solide: 1, neuve: 2 });
  });
  it('donne un nom court', () => {
    expect(notions[0].nom).toBe('A');
    expect(nomCourt('Un très long énoncé qui ne tient jamais sur une seule petite ligne de carte')).toMatch(/…$/);
  });
});

describe('coupe', () => {
  const P = preparer(dom);
  const mesurer = (s: string) => s.length * 7;
  it('fermé : un médaillon par racine, les raisonnements se fondent', () => {
    const c = construire(P, new Set(), new Map(), mesurer);
    expect(c.noeuds.map((n) => n.id).sort()).toEqual(['r:socle', 't:a-ranger']);
    expect(c.liens).toEqual([]); // tout est interne à la région
  });
  it('région ouverte : deux thèmes, un trait compté', () => {
    const c = construire(P, new Set(['r:socle']), new Map(), mesurer);
    const l = c.liens.find((x) => x.genre === 'agrege');
    expect(l?.source.id).toBe('t:bas');
    expect(l?.target.id).toBe('t:haut');
    expect(l?.n).toBe(2);
    expect(c.territoires.map((t) => t.id)).toEqual(['r:socle']);
  });
  it('tout ouvert : jonction pour « a + b », flèche simple pour a → d, confusion c ≠ d', () => {
    const c = construire(P, new Set(['r:socle', 't:bas', 't:haut']), new Map(), mesurer);
    expect(c.noeuds.filter((n) => n.genre === 'jonction')).toHaveLength(1);
    expect(c.liens.filter((l) => l.genre === 'ensemble').map((l) => l.source.id).sort()).toEqual(['a', 'b']);
    expect(c.liens.some((l) => l.genre === 'infere' && l.source.id === 'a' && l.target.id === 'd')).toBe(true);
    expect(c.liens.some((l) => l.genre === 'confusion')).toBe(true);
    // les fondations sont plus haut (y plus petit) que leurs conséquences
    expect(c.parId.get('a')!.cibleY).toBeLessThan(c.parId.get('c')!.cibleY);
  });
  it('garde la position des notions déjà visibles', () => {
    const avant = construire(P, new Set(['r:socle', 't:bas', 't:haut']), new Map(), mesurer);
    avant.parId.get('a')!.x = 123;
    const apres = construire(P, new Set(['r:socle', 't:bas', 't:haut']), avant.parId, mesurer);
    expect(apres.parId.get('a')!.x).toBe(123);
  });
  it('la lignée', () => {
    const l = lignee(P, 'c');
    expect([...l.amont].sort()).toEqual(['a', 'b']);
    expect(lignee(P, 'a').aval.has('c')).toBe(true);
  });
  it('ouvrirPour ouvre la chaîne des ancêtres', () => {
    expect([...ouvrirPour(P, 'c', new Set())].sort()).toEqual(['r:socle', 't:haut']);
  });
  it('enveloppe convexe', () => {
    const h = enveloppe([{ x: 0, y: 0, w: 10, h: 10 }, { x: 100, y: 0, w: 10, h: 10 }], 20);
    expect(h.length).toBeGreaterThan(3);
    expect(Math.min(...h.map((p) => p[0]))).toBeLessThan(-20);
  });
});

describe('pièges', () => {
  it('ne coupe pas une phrase sur un « : » interne', () => {
    const n = analyserNotion('x', 'notions/x.md', "---\ncours: X\n---\n# T\n\n## Pièges vus\n- 2026-12-04 · pratique Q1.6 (décomposition) et Q5.1 (d'une symétrique : vecteurs orthogonaux). Justes seul.\n- 2026-12-02 · leçon : croyait que A = B.\n");
    expect(n.pieges[0]).toEqual({ date: '2026-12-04', contexte: '', texte: "pratique Q1.6 (décomposition) et Q5.1 (d'une symétrique : vecteurs orthogonaux). Justes seul." });
    expect(n.pieges[1]).toEqual({ date: '2026-12-02', contexte: 'leçon', texte: 'croyait que A = B.' });
  });
});

describe('en-tête cassé', () => {
  it('garde cours et forge même si le YAML est invalide', () => {
    const n = analyserNotion('x', 'notions/x.md', '---\ncours: MTH1008\nforge: fragile\nexamen_fait: 2026-12-10 (Pat : fini)\n---\n# T\n');
    expect(n.cours).toBe('MTH1008');
    expect(n.forge).toBe('fragile');
  });
});

describe('plan des niveaux', () => {
  const ns = ['a', 'b', 'c', 'd', 'e'].map((x, i) => note(x, `cours: Y\ntheme: t${i}\nforge: fragile`, i === 4 ? `# ${x}\n\n## Découle de\n- [[a]]\n- [[d]]\n` : `# ${x}\n`));
  const d = construireCarte(ns, [], '2026-12-10').domaines.find((x) => x.cours === 'Y')!;
  const P = preparer(d);
  it('met les fondations dans la première rangée, jusqu\'à quatre par rangée', () => {
    const c = construire(P, new Set(), new Map(), (s) => s.length * 7);
    const plan = planNiveaux(P, c, false)[0];
    const rang = Object.fromEntries(plan.enfants.map((e) => [e.membres[0].id, e.niveau]));
    expect(rang).toEqual({ 't:t0': 0, 't:t1': 0, 't:t2': 0, 't:t3': 0, 't:t4': 1 });
  });
});
