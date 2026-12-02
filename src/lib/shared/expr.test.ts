import { describe, expect, it } from 'vitest';
import { compiler } from './expr.ts';

describe('expressions math', () => {
  it('priorités et puissance à droite', () => {
    expect(compiler('2+3*4').eval({})).toBe(14);
    expect(compiler('2^3^2').eval({})).toBe(512);
    expect(compiler('-x^2').eval({ x: 3 })).toBe(-9);
    expect(compiler('a*sin(b*x)').variables).toEqual(['a', 'b', 'x']);
    expect(compiler('1/(1+exp(-k*(x-x0)))').eval({ k: 1, x: 0, x0: 0 })).toBe(0.5);
    expect(compiler('2*pi').eval({})).toBeCloseTo(6.2832, 3);
  });
  it('refuse le code', () => {
    expect(() => compiler('constructor.constructor("x")()')).toThrow();
    expect(() => compiler('x; alert(1)')).toThrow();
  });
});

describe('expressions logiques', () => {
  const t = (e: string, env: Record<string, number>) => compiler(e, 'logique').eval(env);
  it('notation INF1500', () => {
    expect(t("A·B + C'", { A: 1, B: 1, C: 1 })).toBe(1);
    expect(t("A·B + C'", { A: 0, B: 1, C: 1 })).toBe(0);
    expect(t("A·B + C'", { A: 0, B: 0, C: 0 })).toBe(1);
    expect(t('A ⊕ B', { A: 1, B: 1 })).toBe(0);
    expect(t('NOT A AND B', { A: 0, B: 1 })).toBe(1);
    expect(t("(A + B)'", { A: 0, B: 0 })).toBe(1);
    expect(t("A'·B'", { A: 0, B: 0 })).toBe(1);
    expect(t('A & !B | C', { A: 1, B: 1, C: 0 })).toBe(0);
  });
});
