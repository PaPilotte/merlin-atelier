// Petit analyseur d'expressions SÛR (aucun eval) pour les simulations.
// - mode 'math'   : 2*a*sin(b*x) + x^2, comparaisons, fonctions usuelles.
// - mode 'logique': (A & B) | !C, A·B + C', A ⊕ B, NOT/AND/OR/XOR, 0/1.

export type Mode = 'math' | 'logique';

type Noeud =
  | { k: 'num'; v: number }
  | { k: 'var'; n: string }
  | { k: 'un'; op: string; a: Noeud }
  | { k: 'bin'; op: string; a: Noeud; b: Noeud }
  | { k: 'app'; f: string; args: Noeud[] };

interface Jeton {
  t: 'num' | 'id' | 'op' | '(' | ')' | ',' | 'fin';
  v: string;
  pos: number;
}

const FONCTIONS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  atan2: Math.atan2, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, pow: Math.pow,
  sigmoid: (x) => 1 / (1 + Math.exp(-x)),
  relu: (x) => Math.max(0, x),
  heaviside: (x) => (x >= 0 ? 1 : 0),
  mod: (a, b) => ((a % b) + b) % b
};
const CONSTANTES: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI };

export class ErreurExpression extends Error {
  constructor(message: string, public pos: number) {
    super(message);
  }
}

function tokeniser(src: string, mode: Mode): Jeton[] {
  const out: Jeton[] = [];
  let i = 0;
  const motsLogiques: Record<string, string> = { AND: '&', OR: '|', XOR: '^', NOT: '!', ET: '&', OU: '|', NON: '!' };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new ErreurExpression(`Nombre invalide`, i);
      out.push({ t: 'num', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    if (/[\p{L}_]/u.test(c)) {
      const m = /^[\p{L}_][\p{L}\p{N}_ₐ-ₜ₀-₉]*/u.exec(src.slice(i))!;
      const mot = m[0];
      if (mode === 'logique' && motsLogiques[mot.toUpperCase()] && mot === mot.toUpperCase() && mot.length > 1) {
        out.push({ t: 'op', v: motsLogiques[mot.toUpperCase()], pos: i });
      } else out.push({ t: 'id', v: mot, pos: i });
      i += mot.length;
      continue;
    }
    const deux = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||', '**'].includes(deux)) {
      const norm = deux === '&&' ? '&' : deux === '||' ? '|' : deux === '**' ? '^' : deux;
      out.push({ t: 'op', v: norm, pos: i });
      i += 2;
      continue;
    }
    if (c === '(' || c === ')' || c === ',') { out.push({ t: c, v: c, pos: i }); i++; continue; }
    const simples: Record<string, string> = {
      '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', '·': '*', '/': '/', '÷': '/', '^': '^', '%': '%',
      '<': '<', '>': '>', '!': '!', '~': '!', '¬': '!', '&': '&', '∧': '&', '|': '|', '∨': '|', '⊕': '⊕', "'": "'", '’': "'"
    };
    if (simples[c]) { out.push({ t: 'op', v: simples[c], pos: i }); i++; continue; }
    throw new ErreurExpression(`Caractère inattendu « ${c} »`, i);
  }
  out.push({ t: 'fin', v: '', pos: src.length });
  return out;
}

// Puissances de liaison (Pratt)
function puissance(op: string, mode: Mode): number {
  if (mode === 'logique') {
    switch (op) {
      case '|': case '+': return 10;
      case '^': case '⊕': return 15;
      case '&': case '*': return 20;
      case '==': case '!=': return 5;
      default: return 0;
    }
  }
  switch (op) {
    case '|': return 2;
    case '&': return 3;
    case '==': case '!=': return 4;
    case '<': case '>': case '<=': case '>=': return 5;
    case '+': case '-': return 10;
    case '*': case '/': case '%': return 20;
    case '^': return 30;
    default: return 0;
  }
}

function analyser(src: string, mode: Mode): Noeud {
  const j = tokeniser(src, mode);
  let p = 0;
  const voir = () => j[p];
  const prendre = () => j[p++];

  function prefixe(): Noeud {
    const t = prendre();
    if (t.t === 'num') return { k: 'num', v: parseFloat(t.v) };
    if (t.t === 'id') {
      if (voir().t === '(') {
        prendre();
        const args: Noeud[] = [];
        if (voir().t !== ')') {
          do { args.push(expr(0)); } while (voir().t === ',' && prendre());
        }
        if (prendre().t !== ')') throw new ErreurExpression('Parenthèse fermante attendue', t.pos);
        return { k: 'app', f: t.v, args };
      }
      return { k: 'var', n: t.v };
    }
    if (t.t === '(') {
      const e = expr(0);
      if (prendre().t !== ')') throw new ErreurExpression('Parenthèse fermante attendue', t.pos);
      return e;
    }
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) return { k: 'un', op: t.v, a: expr(25) };
    if (t.t === 'op' && t.v === '!') return { k: 'un', op: '!', a: expr(mode === 'logique' ? 25 : 25) };
    throw new ErreurExpression(t.t === 'fin' ? 'Expression incomplète' : `« ${t.v} » inattendu`, t.pos);
  }

  function expr(min: number): Noeud {
    let g = prefixe();
    for (;;) {
      const t = voir();
      if (t.t === 'op' && t.v === "'") { prendre(); g = { k: 'un', op: '!', a: g }; continue; } // complément postfixe A'
      if (t.t !== 'op') break;
      const bp = puissance(t.v, mode);
      if (bp === 0 || bp <= min) break;
      prendre();
      // ^ (math) est associatif à droite : on relâche d'un cran la liaison du membre de droite.
      const droite = expr(t.v === '^' && mode === 'math' ? bp - 1 : bp);
      g = { k: 'bin', op: t.v, a: g, b: droite };
    }
    return g;
  }

  const r = expr(0);
  if (voir().t !== 'fin') throw new ErreurExpression(`« ${voir().v} » inattendu`, voir().pos);
  return r;
}

function variables(n: Noeud, acc: Set<string>) {
  if (n.k === 'var') { if (!(n.n in CONSTANTES)) acc.add(n.n); }
  else if (n.k === 'un') variables(n.a, acc);
  else if (n.k === 'bin') { variables(n.a, acc); variables(n.b, acc); }
  else if (n.k === 'app') n.args.forEach((a) => variables(a, acc));
}

function evaluer(n: Noeud, env: Record<string, number>, mode: Mode): number {
  switch (n.k) {
    case 'num': return n.v;
    case 'var': {
      if (n.n in env) return env[n.n];
      if (mode === 'math' && n.n in CONSTANTES) return CONSTANTES[n.n];
      throw new ErreurExpression(`Variable inconnue « ${n.n} »`, 0);
    }
    case 'un': {
      const a = evaluer(n.a, env, mode);
      if (n.op === '-') return -a;
      if (n.op === '+') return a;
      return a ? 0 : 1;
    }
    case 'bin': {
      const a = evaluer(n.a, env, mode);
      const b = evaluer(n.b, env, mode);
      if (mode === 'logique') {
        switch (n.op) {
          case '&': case '*': return a && b ? 1 : 0;
          case '|': case '+': return a || b ? 1 : 0;
          case '^': case '⊕': return (a ? 1 : 0) ^ (b ? 1 : 0);
          case '==': return a === b ? 1 : 0;
          case '!=': return a !== b ? 1 : 0;
        }
      }
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '^': return Math.pow(a, b);
        case '<': return a < b ? 1 : 0;
        case '>': return a > b ? 1 : 0;
        case '<=': return a <= b ? 1 : 0;
        case '>=': return a >= b ? 1 : 0;
        case '==': return a === b ? 1 : 0;
        case '!=': return a !== b ? 1 : 0;
        case '&': return a && b ? 1 : 0;
        case '|': return a || b ? 1 : 0;
      }
      throw new ErreurExpression(`Opérateur « ${n.op} » non pris en charge`, 0);
    }
    case 'app': {
      const f = FONCTIONS[n.f];
      if (!f) throw new ErreurExpression(`Fonction inconnue « ${n.f} »`, 0);
      return f(...n.args.map((a) => evaluer(a, env, mode)));
    }
  }
}

export interface Compilee {
  variables: string[];
  eval: (env: Record<string, number>) => number;
}

export function compiler(src: string, mode: Mode = 'math'): Compilee {
  const ast = analyser(src, mode);
  const vs = new Set<string>();
  variables(ast, vs);
  return { variables: [...vs].sort(), eval: (env) => evaluer(ast, env, mode) };
}

/** Variante qui ne lève jamais : renvoie l'erreur sous forme de texte. */
export function essayerCompiler(src: string, mode: Mode = 'math'): Compilee | { erreur: string } {
  try {
    return compiler(src, mode);
  } catch (e) {
    return { erreur: e instanceof Error ? e.message : String(e) };
  }
}
