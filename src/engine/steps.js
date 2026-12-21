// What a step claims, and whether the exact engine can settle it.

import { parseStep } from './parse.js';
import { toRF, rfEqual } from './rational-fn.js';
import {
  rat, rAdd, rSub, rMul, rDiv, rEq, rIsZero, rStr, rNeg,
  pAdd, pSub, pMul, pDeriv, pEval, pDivLinear, pTrim, pRationalRoots, pToString, pIsZero,
} from './rat.js';

export const KINDS = ['identity', 'equation', 'derivative', 'integral', 'limit', 'given', 'unsupported'];

/** Classify a single step by what its left-hand side is. */
export function classify(ast) {
  switch (ast.t) {
    case 'deriv': return 'derivative';
    case 'int': return 'integral';
    case 'lim': return 'limit';
    default: return 'identity';
  }
}

/** Exact limit of a rational function at a rational point, cancelling (x-a). */
export function limitAt(body, at, v = 'x') {
  const rf = toRF(body, v);
  if (!rf) return null;
  let num = rf.num;
  let den = rf.den;
  let guard = 0;
  while (pEval(den, at).n === 0n) {
    if (guard++ > 20) return null;
    const dn = pDivLinear(num, at);
    const dd = pDivLinear(den, at);
    if (dn.r.n !== 0n || dd.r.n !== 0n) return null; // genuinely infinite or not rational
    num = dn.q;
    den = dd.q;
  }
  const dv = pEval(den, at);
  if (dv.n === 0n) return null;
  return { value: rDiv(pEval(num, at), dv), num, den, num0: rf.num, den0: rf.den };
}

const ok = (kind, message, extra = {}) => ({ ok: true, kind, message, ...extra });
const bad = (kind, message, extra = {}) => ({ ok: false, kind, message, ...extra });

/**
 * Check one step exactly. `prev` is the previous step's source text, used by
 * equation steps (a despeje step is valid when it keeps the same solution).
 */
export function checkExact(stepSrc, prevSrc = null) {
  let rel;
  try {
    rel = parseStep(stepSrc);
  } catch (err) {
    return bad('unsupported', err.message);
  }
  const kind = classify(rel.lhs);

  if (kind === 'derivative') {
    const f = toRF(rel.lhs.body);
    const g = toRF(rel.rhs);
    if (!f || !g) return bad('derivative', 'no puedo comparar esta expresión de forma exacta');
    if (f.den.length > 1) return bad('derivative', 'la derivada de un cociente todavía no está soportada');
    if (!rfEqual({ num: pDeriv(f.num), den: [rat(1n)] }, g)) {
      return bad('derivative', `la derivada da ${pToString(pDeriv(f.num))}, no ${pToString(g.num)}${g.den.length > 1 ? '/' + pToString(g.den) : ''}`);
    }
    return ok('derivative', `la derivada es ${pToString(pDeriv(f.num))}`);
  }

  if (kind === 'integral') {
    const rhs = dropConstant(rel.rhs);
    const F = toRF(rhs);
    const f = toRF(rel.lhs.body);
    if (!F || !f) return bad('integral', 'no puedo comparar esta primitiva de forma exacta');
    if (!rfEqual({ num: pDeriv(F.num), den: F.den }, f)) {
      return bad('integral', `la derivada de tu resultado da ${pToString(pDeriv(F.num))}, no ${pToString(f.num)}`);
    }
    return ok('integral', 'derivando tu resultado vuelve al integrando');
  }

  if (kind === 'limit') {
    if (rel.lhs.to.t !== 'num') return bad('limit', 'el punto del límite tiene que ser un número exacto');
    const res = limitAt(rel.lhs.body, rel.lhs.to.v);
    if (!res) return bad('limit', 'no puedo calcular este límite de forma exacta');
    const rhs = toRF(rel.rhs);
    if (!rhs || rhs.den.length > 1) return bad('limit', 'el lado derecho tiene que ser un número');
    const target = pEval(rhs.num, rat(0n));
    if (!rEq(res.value, target)) return bad('limit', `el límite da ${rStr(res.value)}, no ${rStr(target)}`);
    return ok('limit', `el límite da ${rStr(res.value)}`, { limit: res });
  }

  // identity or equation: both sides are rational functions of x
  const L = toRF(rel.lhs);
  const R = toRF(rel.rhs);
  if (!L || !R) return bad('identity', 'esta expresión tiene funciones que el motor exacto no compara');
  const domain = [...domainConditions(L), ...domainConditions(R)];

  if (prevSrc) {
    const prev = safeStep(prevSrc);
    const P = prev ? toRF(prev.lhs) : null;
    const Q = prev ? toRF(prev.rhs) : null;
    const linPrev = P && Q ? linearForm(pSub(pMul(P.num, Q.den), pMul(Q.num, P.den))) : null;
    const linCur = linearForm(pSub(pMul(L.num, R.den), pMul(R.num, L.den)));
    if (linPrev && linCur) {
      const [a1, b1] = linPrev;
      const [a2, b2] = linCur;
      const prevIsIdentity = rIsZero(a1) && rIsZero(b1);
      if (!prevIsIdentity && rIsZero(a2) && rIsZero(b2)) return bad('equation', 'este paso quedó 0 = 0: se perdió la ecuación');
      if (prevIsIdentity) {
        // A chain of identities has to be a chain: the previous step has to end
        // where this one starts. A true identity that does not follow is the
        // mistake a first-year student actually makes.
        if (!rfEqual(Q, L)) return bad('discontinuo', 'es verdadero, pero no se sigue del paso anterior: el lado derecho del anterior no es el izquierdo de este');
      }
      else {
        if (rIsZero(a1)) return bad('equation', 'el paso anterior no tiene solución');
        if (rIsZero(a2)) return bad('equation', 'este paso no tiene solución y el anterior sí');
        const s1 = rDiv(rNeg(b1), a1);
        const s2 = rDiv(rNeg(b2), a2);
        if (!rEq(s1, s2)) return bad('equation', `no es equivalente: cambia la solución (${rStr(s1)} vs ${rStr(s2)})`);
        return ok('equation', `misma solución: x = ${rStr(s2)}`, { solution: s2 });
      }
    }
    // Not linear: two equations that differ by a constant factor are the same
    // equation rewritten, and must not come back red.
    const prevDiff = P && Q ? pSub(pMul(P.num, Q.den), pMul(Q.num, P.den)) : null;
    const curDiff = pSub(pMul(L.num, R.den), pMul(R.num, L.den));
    if (prevDiff && !pIsZero(prevDiff) && !pIsZero(curDiff) && proportional(prevDiff, curDiff)) {
      return ok('equation', 'es la misma ecuación, escrita de otra forma');
    }
  }

  // Whatever came before, an identity has to start where the previous step
  // ended, unless the previous step was an equation being worked on.
  if (prevSrc) {
    const prev = safeStep(prevSrc);
    const prevL = prev ? toRF(prev.lhs) : null;
    const prevR = prev ? toRF(prev.rhs) : null;
    const prevIsEquation = prevL && prevR && !rfEqual(prevL, prevR);
    if (prevR && !prevIsEquation && !rfEqual(prevR, L)) {
      return bad('discontinuo', 'es verdadero, pero no se sigue del paso anterior: el lado derecho del anterior no es el izquierdo de este');
    }
  }

  if (rfEqual(L, R)) {
    const conds = [...new Set(domain.flatMap((d) => pRationalRoots(d).map(rStr)))];
    return ok('identity', 'los dos lados son iguales como funciones racionales', { domain: conds });
  }
  const diff = pSub(pMul(L.num, R.den), pMul(R.num, L.den));
  return bad(prevSrc ? 'equation' : 'identity', `la diferencia da ${pToString(diff)}, no 0`);
}

/** True when one polynomial is a constant multiple of the other. */
function proportional(a, b) {
  const n = Math.max(a.length, b.length);
  let factor = null;
  for (let i = 0; i < n; i++) {
    const x = a[i] || rat(0n);
    const y = b[i] || rat(0n);
    if (rIsZero(y)) { if (!rIsZero(x)) return false; continue; }
    const k = rDiv(x, y);
    if (factor === null) factor = k;
    else if (!rEq(factor, k)) return false;
  }
  return factor !== null;
}

function domainConditions(rf) {
  return rf && rf.den.length > 1 ? [rf.den] : [];
}

function safeStep(src) {
  try { return parseStep(src); } catch { return null; }
}

/** Drop a trailing "+ C" (the constant of integration) from an AST. */
export function dropConstant(ast) {
  if (ast.t !== 'add') return ast;
  const terms = ast.a.filter((t) => !(t.t === 'var' && t.n !== 'x'));
  if (terms.length === ast.a.length) return ast;
  return terms.length === 1 ? terms[0] : { t: 'add', a: terms };
}

/** Linear form [a, b] meaning a*x + b, or null if the polynomial is not linear. */
export function linearForm(p) {
  const t = pTrim(p);
  if (t.length > 2) return null;
  return [t[1] || rat(0n), t[0] || rat(0n)];
}
