import { describe, expect, it } from 'vitest';
import { rendre, rendreLigne } from './markdown.ts';

const estMaths = (h: string) => h.includes('class="katex');

describe('LaTeX', () => {
  it('rend les maths en ligne et en bloc', () => {
    expect(estMaths(rendre('soit $\\det(A) = ad - bc$ ici'))).toBe(true);
    expect(rendre('$$\nA = \\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}\n$$')).toContain('katex-display');
    expect(rendre('\\[ \\lambda^2 - 4 = 0 \\]')).toContain('katex-display');
    expect(estMaths(rendre('et \\(x^2\\) aussi'))).toBe(true);
    expect(rendre('bloc dans le texte : $$\\sum_{i=1}^n i$$ fin')).toContain('katex-display');
  });
  it('laisse les montants et le code tranquilles', () => {
    expect(estMaths(rendre('Ça coûte 20 $ et 30 $.'))).toBe(false);
    expect(estMaths(rendre('entre 5$ et 10$'))).toBe(false);
    expect(estMaths(rendre('`$x$` dans du code'))).toBe(false);
    expect(estMaths(rendre('```\n$$ pas des maths $$\n```'))).toBe(false);
    expect(rendre('un \\$ littéral')).toContain('$');
  });
  it('ne plante pas sur du LaTeX invalide et refuse les liens', () => {
    expect(() => rendre('$\\frac{1}{$')).not.toThrow();
    // le source reste visible en annotation (texte), mais aucun lien n'est créé
    expect(rendre('$\\href{javascript:alert(1)}{x}$')).not.toMatch(/<a\s|href=/);
    expect(rendre('$x$ <script>alert(1)</script>')).not.toContain('<script>');
  });
  it('enveloppe les tableaux pour le défilement horizontal', () => {
    const h = rendre('| a | b |\n|---|---|\n| $\\lambda$ | 2 |');
    expect(h).toMatch(/^<div class="tableau"><table>[\s\S]*<\/table><\/div>/);
    expect(estMaths(h)).toBe(true);
    expect(rendre('<table>x</table>')).not.toContain('<table>'); // HTML brut toujours échappé
  });
  it('rend les options de QCM', () => {
    expect(estMaths(rendreLigne('$\\lambda = 2$'))).toBe(true);
    expect(rendreLigne('<b>x</b>')).not.toContain('<b>');
  });
});
