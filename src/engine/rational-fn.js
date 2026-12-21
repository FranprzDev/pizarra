// AST -> rational function over the variable x (num/den polynomials).
// Returns null when the expression is outside what exact algebra can decide
// (sin, ln, ...), so callers can say "not checkable" instead of guessing.

import { rat, ONE, pAdd, pMul, pPow, pConst, pTrim, pZero } from './rat.js';

export function toRF(ast, v = 'x') {
  switch (ast.t) {
    case 'num':
      return { num: pConst(ast.v), den: [ONE] };
    case 'var':
      if (ast.n === v) return { num: [rat(0n), rat(1n)], den: [ONE] };
      return null; // other letters are opaque constants
    case 'add': {
      let acc = { num: pZero(), den: [ONE] };
      for (const term of ast.a) {
        const t = toRF(term, v);
        if (!t) return null;
        acc = { num: pAdd(pMul(acc.num, t.den), pMul(t.num, acc.den)), den: pMul(acc.den, t.den) };
      }
      return acc;
    }
    case 'mul': {
      let acc = { num: [ONE], den: [ONE] };
      for (const f of ast.a) {
        const t = toRF(f, v);
        if (!t) return null;
        acc = { num: pMul(acc.num, t.num), den: pMul(acc.den, t.den) };
      }
      return acc;
    }
    case 'div': {
      const n = toRF(ast.n, v);
      const d = toRF(ast.d, v);
      if (!n || !d || d.num.length === 0) return null;
      return { num: pMul(n.num, d.den), den: pMul(n.den, d.num) };
    }
    case 'pow': {
      const b = toRF(ast.b, v);
      if (!b) return null;
      if (ast.e >= 0) return { num: pPow(b.num, ast.e), den: pPow(b.den, ast.e) };
      if (b.num.length === 0) return null;
      return { num: pPow(b.den, -ast.e), den: pPow(b.num, -ast.e) };
    }
    default:
      return null;
  }
}

export const rfEqual = (a, b) => pTrim(pAdd(pMul(a.num, b.den), pMul(b.num, a.den).map((c) => ({ n: -c.n, d: c.d })))).length === 0;

/** Denominators that must be non-zero for the identity to be valid. */
export function domainConditions(...rfs) {
  const out = [];
  for (const rf of rfs) {
    if (!rf) continue;
    if (rf.den.length > 1) out.push(rf.den);
  }
  return out;
}
