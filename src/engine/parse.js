// Parser for the math students actually type: "lim x->2 (x^2-4)/(x-2) = 4",
// "d/dx (x^3-3x^2+2x) = 3x^2-6x+2", "int (3x^2+2x) dx = x^3+x^2+C".
// Deliberately small: no floats in the result, no functions beyond the ones the
// exact engine knows how to compare structurally.

import { rat } from './rat.js';

const FUNCTIONS = ['sin', 'cos', 'tan', 'ln', 'exp', 'sqrt'];

function tokenize(src) {
  const s = String(src)
    .replace(/∫/g, ' int ')
    .replace(/√/g, 'sqrt')
    .replace(/[−–]/g, '-')
    .replace(/·/g, '*')
    .replace(/π/g, 'pi');
  const toks = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9]/.test(s[j])) j++;
      let text = s.slice(i, j);
      if (s[j] === '.' && /[0-9]/.test(s[j + 1] || '')) {
        let k = j + 1;
        while (k < s.length && /[0-9]/.test(s[k])) k++;
        const frac = s.slice(j + 1, k);
        text = `${text}.${frac}`;
        j = k;
      }
      i = j;
      const [ip, fp = ''] = text.split('.');
      toks.push({ k: 'num', v: rat(BigInt(ip + fp), 10n ** BigInt(fp.length)) });
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i;
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
      const word = s.slice(i, j);
      if (word === 'd') {
        const m = /^d\s*\/\s*d\s*([a-zA-Z])\b/.exec(s.slice(i));
        if (m) { toks.push({ k: 'deriv', v: m[1] }); i += m[0].length; continue; }
      }
      toks.push({ k: 'id', v: word });
      i = j;
      continue;
    }
    if (s.startsWith('->', i) || s.startsWith('→', i)) { toks.push({ k: 'arrow' }); i += s.startsWith('->', i) ? 2 : 1; continue; }
    if ('+-*/^(),='.includes(c)) { toks.push({ k: c }); i++; continue; }
    throw new Error(`no entiendo el símbolo "${c}"`);
  }
  return toks;
}

function parseTokens(toks) {
  let p = 0;
  let stopAtDx = false;
  const peek = () => toks[p];
  const eat = (k) => (toks[p] && toks[p].k === k ? (p++, true) : false);

  const sum = () => {
    let node = product();
    while (peek() && (peek().k === '+' || peek().k === '-')) {
      const op = toks[p++].k;
      const right = product();
      node = op === '+' ? { t: 'add', a: [node, right] } : { t: 'add', a: [node, { t: 'mul', a: [{ t: 'num', v: rat(-1n) }, right] }] };
    }
    return node;
  };

  const startsFactor = (t) => t && (t.k === 'num' || t.k === 'id' || t.k === '(' || t.k === 'deriv' || t.k === 'int' || t.k === 'lim');

  const product = () => {
    let node = unary();
    for (;;) {
      const t = peek();
      if (!t) break;
      if (t.k === '*' || t.k === '/') {
        p++;
        const right = unary();
        node = t.k === '*' ? { t: 'mul', a: [node, right] } : { t: 'div', n: node, d: right };
        continue;
      }
      if (stopAtDx && t.k === 'id' && t.v === 'dx') break;
      if (startsFactor(t)) { node = { t: 'mul', a: [node, unary()] }; continue; }
      break;
    }
    return node;
  };

  const unary = () => {
    if (eat('-')) return { t: 'mul', a: [{ t: 'num', v: rat(-1n) }, unary()] };
    if (eat('+')) return unary();
    return power();
  };

  const power = () => {
    const base = atom();
    if (eat('^')) {
      const e = unary();
      if (e.t !== 'num' || e.v.d !== 1n) throw new Error('el exponente tiene que ser un entero');
      return { t: 'pow', b: base, e: Number(e.v.n) };
    }
    return base;
  };

  const atom = () => {
    const t = peek();
    if (!t) throw new Error('falta un término');
    if (t.k === 'num') { p++; return { t: 'num', v: t.v }; }
    if (t.k === '(') {
      p++;
      const e = sum();
      if (!eat(')')) throw new Error('falta cerrar un paréntesis');
      return e;
    }
    if (t.k === 'deriv') {
      p++;
      return { t: 'deriv', v: t.v, body: sum() };
    }
    if (t.k === 'id') {
      p++;
      const w = t.v;
      if (w === 'lim') {
        const vt = peek();
        if (!vt || vt.k !== 'id') throw new Error('después de "lim" va la variable');
        p++;
        if (!eat('arrow')) throw new Error('falta "->" en el límite, por ejemplo lim x->2 (x+2)');
        const to = unary();
        return { t: 'lim', v: vt.v, to, body: sum() };
      }
      if (w === 'int') {
        stopAtDx = true;
        const body = sum();
        stopAtDx = false;
        if (peek() && peek().k === 'id' && peek().v === 'dx') p++;
        return { t: 'int', v: 'x', body };
      }
      if (FUNCTIONS.includes(w)) {
        if (!eat('(')) throw new Error(`después de ${w} va un paréntesis`);
        const a = sum();
        if (!eat(')')) throw new Error('falta cerrar un paréntesis');
        return { t: 'fn', f: w, a };
      }
      if (w === 'pi' || w === 'e') throw new Error(`"${w}" todavía no está soportado: el motor trabaja con números exactos`);
      if (w === 'dx') throw new Error('"dx" sobra: escribí el cuerpo de la integral');
      return { t: 'var', n: w };
    }
    throw new Error(`no esperaba "${t.k}"`);
  };

  const node = sum();
  if (p < toks.length) throw new Error(`sobra "${toks[p].v || toks[p].k}"`);
  return node;
}

export function parseExpression(src) {
  const toks = tokenize(src);
  if (!toks.length) throw new Error('la expresión está vacía');
  return parseTokens(toks);
}

/** Split a step at the top-level "=" and parse both sides. */
export function parseStep(src) {
  const s = String(src).trim();
  if (!s) throw new Error('el paso está vacío');
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && c === '=' && s[i + 1] !== '>' && s[i - 1] !== '-' && s[i - 1] !== '=') { cut = i; break; }
  }
  if (cut < 0) throw new Error('cada paso tiene que ser una igualdad: algo = algo');
  const lhsSrc = s.slice(0, cut).trim();
  const rhsSrc = s.slice(cut + 1).trim();
  if (!lhsSrc || !rhsSrc) throw new Error('falta un lado de la igualdad');
  return { lhs: parseExpression(lhsSrc), rhs: parseExpression(rhsSrc), lhsSrc, rhsSrc };
}

export { tokenize };
