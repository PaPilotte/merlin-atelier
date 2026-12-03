// Rendu Markdown commun (serveur + navigateur). Le HTML brut est ÉCHAPPÉ (le texte vient de Merlin
// ou de fichiers) et les liens sont filtrés : aucune injection de script possible.
import { Marked, type Tokens } from 'marked';
import katex from 'katex';
import hljs from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import yaml from 'highlight.js/lib/languages/yaml';
import vhdl from 'highlight.js/lib/languages/vhdl';
import verilog from 'highlight.js/lib/languages/verilog';
import java from 'highlight.js/lib/languages/java';
import x86asm from 'highlight.js/lib/languages/x86asm';
import markdown from 'highlight.js/lib/languages/markdown';
import sql from 'highlight.js/lib/languages/sql';

for (const [n, l] of Object.entries({ python, c, cpp, javascript, typescript, bash, json, yaml, vhdl, verilog, java, x86asm, markdown, sql }))
  hljs.registerLanguage(n, l);
hljs.registerAliases(['py'], { languageName: 'python' });
hljs.registerAliases(['js'], { languageName: 'javascript' });
hljs.registerAliases(['ts'], { languageName: 'typescript' });
hljs.registerAliases(['sh', 'shell'], { languageName: 'bash' });
hljs.registerAliases(['asm', 'nasm'], { languageName: 'x86asm' });
hljs.registerAliases(['md'], { languageName: 'markdown' });

export function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function urlSure(href: string): string | null {
  const h = href.trim();
  if (/^(https?:|mailto:)/i.test(h)) return h;
  if (/^[/#?]/.test(h) && !h.startsWith('//')) return h;
  if (/^[\w./-]+$/.test(h) && !/^\w+:/.test(h)) return h;
  return null;
}

export function slugLien(l: string): string {
  return l
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ─── Mathématiques (LaTeX → KaTeX) ────────────────────────────────────────
// $…$ et \(…\) en ligne, $$…$$ et \[…\] en bloc. Pour $…$ : pas d'espace juste après le $ ouvrant
// ni juste avant le $ fermant, et pas de chiffre juste après (« 20 $ et 30 $ » reste du texte).
// trust: false (défaut) : \href, \url, \includegraphics… sont refusés.
function maths(tex: string, bloc: boolean): string {
  return katex.renderToString(tex, { displayMode: bloc, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
}
const MATHS_BLOC = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[^\S\n]*(?:\n|$)/;
const MATHS_LIGNE = /^(?:\$\$([\s\S]+?)\$\$|\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)|\\\(([\s\S]+?)\\\))/;
const extensionsMaths = [
  {
    name: 'mathsBloc',
    level: 'block' as const,
    start: (src: string) => src.match(/^ {0,3}(?:\$\$|\\\[)/m)?.index,
    tokenizer(src: string) {
      const r = MATHS_BLOC.exec(src.replace(/^ {0,3}/, ''));
      if (r) return { type: 'mathsBloc', raw: src.slice(0, src.length - src.replace(/^ {0,3}/, '').length) + r[0], tex: (r[1] ?? r[2]).trim() };
    },
    renderer: (t: Tokens.Generic) => `<div class="maths-bloc">${maths(t.tex as string, true)}</div>`
  },
  {
    name: 'mathsLigne',
    level: 'inline' as const,
    start: (src: string) => src.match(/\$|\\\(/)?.index,
    tokenizer(src: string) {
      const r = MATHS_LIGNE.exec(src);
      if (r) return { type: 'mathsLigne', raw: r[0], tex: (r[1] ?? r[2] ?? r[3]).trim(), bloc: r[1] !== undefined };
    },
    renderer: (t: Tokens.Generic) => (t.bloc ? `<span class="maths-bloc">${maths(t.tex as string, true)}</span>` : maths(t.tex as string, false))
  }
];

export interface OptionsRendu {
  /** slugs existants : les liens vers une note absente sont marqués « fantôme » */
  existants?: Set<string>;
  /** slug → titre : un [[slug]] sans alias affiche le titre de la notion */
  titres?: Record<string, string>;
}

function creer(opts: OptionsRendu) {
  const m = new Marked({ gfm: true, breaks: true });
  m.use({
    extensions: [
      ...extensionsMaths,
      {
        name: 'wikilien',
        level: 'inline',
        start: (src: string) => src.indexOf('[['),
        tokenizer(src: string) {
          const r = /^\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/.exec(src);
          if (r) return { type: 'wikilien', raw: r[0], cible: r[1].trim(), alias: (r[3] ?? r[1]).trim() };
        },
        renderer(t: Tokens.Generic) {
          const brut = t.cible as string;
          const fichiers: Record<string, string> = { apprenti: '/memoire?f=apprenti.md', ajustements: '/memoire?f=ajustements.md', ACCUEIL: '/grimoire/carte' };
          if (fichiers[brut]) return `<a class="wl" href="${fichiers[brut]}">${echapper(t.alias as string)}</a>`;
          const exact = opts.existants?.has(brut);
          const slug = exact ? brut : slugLien(brut);
          const absent = opts.existants && !exact && !opts.existants.has(slug);
          const sansAlias = t.alias === t.cible;
          const texte = sansAlias && opts.titres?.[slug] ? opts.titres[slug] : (t.alias as string);
          return `<a class="wl${absent ? ' fantome' : ''}" href="/grimoire/n/${encodeURIComponent(slug)}" data-slug="${echapper(slug)}" title="${echapper(slug)}">${echapper(texte)}</a>`;
        }
      }
    ],
    renderer: {
      html(t: Tokens.HTML | Tokens.Tag) {
        return echapper(t.text);
      },
      link(t: Tokens.Link) {
        const href = urlSure(t.href);
        const texte = this.parser.parseInline(t.tokens);
        if (!href) return texte;
        const ext = /^https?:/i.test(href);
        return `<a href="${echapper(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${texte}</a>`;
      },
      image(t: Tokens.Image) {
        const href = urlSure(t.href);
        if (!href || /^https?:/i.test(href)) return echapper(t.text || '');
        return `<img src="${echapper(href)}" alt="${echapper(t.text)}" loading="lazy">`;
      },
      code(t: Tokens.Code) {
        const lang = (t.lang ?? '').trim().split(/\s/)[0].toLowerCase();
        let corps: string;
        if (lang && hljs.getLanguage(lang)) corps = hljs.highlight(t.text, { language: lang, ignoreIllegals: true }).value;
        else corps = echapper(t.text);
        const ascii = !lang || lang === 'text' || lang === 'txt' || lang === 'ascii';
        return `<div class="bloc-code${ascii ? ' ascii' : ''}">${lang && !ascii ? `<span class="lang">${echapper(lang)}</span>` : ''}<button class="copier" type="button" data-copier aria-label="Copier">⧉</button><pre><code>${corps}</code></pre></div>`;
      }
    }
  });
  return m;
}

const cache = new Map<string, Marked>();
export function rendre(md: string, opts: OptionsRendu = {}): string {
  const simple = !opts.existants && !opts.titres;
  let m = simple ? cache.get('_') : undefined;
  if (!m) m = creer(opts);
  if (simple) cache.set('_', m);
  // Les tableaux défilent à l'horizontale au lieu d'écraser leurs colonnes (le HTML brut étant
  // échappé, seules les balises <table> produites par le rendu sont concernées).
  return (m.parse(md ?? '', { async: false }) as string).replace(/<table>/g, '<div class="tableau"><table>').replace(/<\/table>/g, '</table></div>');
}

/** Une ligne de Markdown en ligne (options de QCM) : maths, gras, code ; HTML échappé. */
export function rendreLigne(md: string): string {
  let m = cache.get('_');
  if (!m) cache.set('_', (m = creer({})));
  return m.parseInline(md ?? '', { async: false }) as string;
}

// ─── Lecture du format de Merlin ──────────────────────────────────────────
/** « B · 70% · ma pensée » → réponse, confiance, pensée */
export function lirePensee(t: string): { reponse: string; confiance: number | null; pensee: string } | null {
  const fin = /^([\s\S]*?)\s*·\s*(\d{1,3})\s*%\s*$/.exec(t);
  if (fin && !/^\s*[A-Ea-e]\s*·/.test(t)) return { reponse: '', confiance: Math.min(100, Number(fin[2])), pensee: fin[1].trim() };
  const m = /^\s*([A-Ea-e]|[^·\n]{1,24}?)\s*·\s*(\d{1,3})\s*%\s*(?:·\s*([\s\S]*))?$/.exec(t);
  if (!m) {
    // QCM sans barre de confiance : « B · pensée » (ou « B » seul n'est pas un format reconnu)
    const s = /^\s*([A-E])\s*·\s*([\s\S]+)$/.exec(t);
    return s ? { reponse: s[1], confiance: null, pensee: s[2].trim() } : null;
  }
  return { reponse: m[1].trim(), confiance: Math.min(100, Number(m[2])), pensee: (m[3] ?? '').trim() };
}

/** Dernière position « 📍 3/7 · étape » dans un texte */
export function lirePosition(t: string): { etape: number; total: number; nom: string } | null {
  const tous = [...t.matchAll(/📍\s*(\d+)\s*\/\s*(\d+)\s*(?:·\s*([^\n]+))?/g)];
  const d = tous.at(-1);
  return d ? { etape: Number(d[1]), total: Number(d[2]), nom: (d[3] ?? '').replace(/[*_`]/g, '').trim() } : null;
}

/**
 * Une ligne d'option de QCM : « A. … », « B) … », « (C) … », « D : … », « E — … », « **A.** … », « - **B)** … »,
 * en majuscules ou minuscules. Il faut une ponctuation (ou du gras) autour de la lettre : « A est… » n'en est pas une.
 */
const LIGNE_QCM = /^\s*(?:[-*+•]\s+)?(\*\*|__)?(\()?([A-Fa-f])(\))?(\*\*|__)?\s*([.:]|[-–—](?=\s))?(\*\*|__)?\s+(.+?)\s*$/;

function ligneQcm(l: string): { lettre: string; texte: string } | null {
  const m = LIGNE_QCM.exec(l);
  if (!m) return null;
  const [, gras1, par1, lettre, par2, gras2, ponct, gras3, texte] = m;
  const delimite = !!(par2 || ponct || (gras1 && (gras2 || gras3)));
  if (!delimite || (par1 && !par2)) return null;
  // une minuscule seule suivie d'un point (« a. ») est trop souvent du texte : on exige ) ou (
  if (lettre === lettre.toLowerCase() && !par2) return null;
  return { lettre: lettre.toUpperCase(), texte: texte.replace(/\*\*|__/g, '').trim() };
}

/**
 * QCM écrit dans le texte : des lignes d'options consécutives (A, B, C…), les lignes vides permises.
 * Au moins 3 options, ou 2 si elles terminent le message (vrai/faux, « lequel des deux ? »).
 * Les blocs de code sont ignorés.
 */
export function lireQcm(t: string): { lettre: string; texte: string }[] | null {
  const lignes = (t ?? '').replace(/```[\s\S]*?```/g, '').split('\n');
  let meilleur: { lettre: string; texte: string }[] = [];
  let meilleurFin = false;
  let courant: { lettre: string; texte: string }[] = [];
  let vuQuestion = false; // une question précède : deux options suffisent alors
  let courantQ = false;
  const clore = (fin: boolean) => {
    if (courant.length >= 2 && (courant.length > meilleur.length || (fin && courant.length === meilleur.length))) {
      meilleur = courant;
      meilleurFin = fin && courantQ;
    }
    courant = [];
  };
  let apres = 0; // lignes non vides après la dernière option
  for (const l of lignes) {
    const o = ligneQcm(l);
    if (o && o.lettre.charCodeAt(0) - 65 === courant.length) {
      if (!courant.length) courantQ = vuQuestion;
      courant.push(o);
      apres = 0;
    } else if (o && o.lettre === 'A') {
      clore(false);
      courantQ = vuQuestion;
      courant = [o];
      apres = 0;
    } else if (l.trim()) {
      if (l.includes('?')) vuQuestion = true;
      // une ligne de texte après les options : on accepte une courte question de relance (« Ta réponse ? »)
      if (courant.length && ++apres <= 1 && l.trim().length < 140) continue;
      clore(false);
    }
  }
  clore(true);
  if (meilleur.length >= 3 || (meilleur.length === 2 && meilleurFin)) return meilleur;
  return null;
}
