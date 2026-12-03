import { describe, expect, it } from 'vitest';
import { couperPhrases, pourLaVoix } from './conversation.ts';

describe('couperPhrases', () => {
  it('coupe aux fins de phrase et garde le reste', () => {
    const r = couperPhrases('Bonjour Pat, ravi de te revoir. On reprend les dérivées ? Dis-moi ce que');
    expect(r.phrases).toEqual(['Bonjour Pat, ravi de te revoir.', 'On reprend les dérivées ?']);
    expect(r.reste).toBe('Dis-moi ce que');
  });
  it('ne coupe pas sur une abréviation courte', () => {
    expect(couperPhrases('M. Dupont arrive. ').phrases).toEqual(['M. Dupont arrive.']);
  });
  it('attend la fermeture des blocs de code et de formules', () => {
    const r = couperPhrases('Regarde. ```\nx = 1. y = 2.\n');
    expect(r.phrases).toEqual(['Regarde.']);
    expect(r.reste.startsWith('```')).toBe(true);
    const r2 = couperPhrases(r.reste + '```\nVoilà le code. ');
    expect(r2.phrases).toEqual(['Voilà le code.']);
  });
  it('vide le reste en fin de réponse', () => {
    expect(couperPhrases('Et voilà', true)).toEqual({ phrases: ['Et voilà'], reste: '' });
  });
  it('coupe aux sauts de ligne (listes)', () => {
    expect(couperPhrases('- premier point\n- second point\n').phrases).toEqual(['- premier point', '- second point']);
  });
});

describe('pourLaVoix', () => {
  it('retire le Markdown et garde le texte des liens', () => {
    expect(pourLaVoix('**Bravo** ! Revois [[derivees|les dérivées]] et [ce lien](http://x).')).toBe('Bravo ! Revois les dérivées et ce lien.');
  });
});
