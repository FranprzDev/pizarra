// Compile a student's step into Lean 4 theorems the kernel can decide.
// One theorem per step, all in one file, so a single Lean run checks the whole
// exercise and each diagnostic can be mapped back to the step that produced it.

import { parseStep } from '../engine/parse.js';
import { toRF } from '../engine/rational-fn.js';
import { limitAt, dropConstant, linearForm } from '../engine/steps.js';
import { rat, rDiv, rIsZero, pToInts, pTrim, pDeriv, pMul, pSub, pEval, pConst } from '../engine/rat.js';
import { PRELUDE } from './prelude.js';

const intList = (xs) => `[${xs.join(', ')}]`;

/** Integer coefficient list of a polynomial (clears denominators). */
function polyInts(p) {
  const t = pTrim(p);
  if (!t.length) return { list: [], scale: 1n };
  const { coeffs, scale } = pToInts(t);
  return { list: coeffs, scale };
}

/** Integer lists for a rational function, scaling num and den by the same k. */
function rfInts(rf) {
  let l = 1n;
  const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a || 1n; };
  for (const c of [...rf.num, ...rf.den]) l = (l * c.d) / gcd(l, c.d);
  return {
    num: pTrim(rf.num).map((c) => c.n * (l / c.d)),
    den: pTrim(rf.den).map((c) => c.n * (l / c.d)),
  };
}

const isConst = (p) => pTrim(p).length <= 1;

function negStr(v) { return v < 0n ? `(${v})` : `${v}`; }

/**
 * Build the Lean file for a list of step sources.
 * Returns the file text plus, per step, the theorem(s) it produced.
 */
export function buildLeanFile(stepSources, { mode = 'auto' } = {}) {
  const lines = PRELUDE.split('\n');
  const steps = [];
  const push = (line) => { lines.push(line); return lines.length; };

  stepSources.forEach((src, index) => {
    const name = `paso_${index + 1}`;
    const entry = { index, name, kind: 'unsupported', theorems: [], line: null, note: null, statement: null };
    steps.push(entry);

    let rel;
    try {
      rel = parseStep(src);
    } catch (err) {
      entry.note = `no pude leer el paso: ${err.message}`;
      return;
    }

    const emit = (code) => {
      if (entry.line === null) entry.line = lines.length + 1;
      push(code);
      entry.theorems.push(code);
    };

    // --- derivative: d/dx f = g  becomes  pderiv f = g ---
    if (rel.lhs.t === 'deriv') {
      const f = toRF(rel.lhs.body);
      const g = toRF(rel.rhs);
      if (!f || !g || !isConst(f.den)) { entry.note = 'la capa Lean no cubre esta derivada'; entry.kind = 'derivative'; return; }
      const fi = polyInts(f.num);
      const gi = rfInts(g);
      entry.kind = 'derivative';
      if (gi.den.length === 1 && gi.den[0] === 1n) {
        emit(`theorem ${name} : Pz.pderiv ${intList(fi.list)} = ${intList(gi.num)} := by decide`);
      } else {
        emit(`theorem ${name} : Pz.pmul (Pz.pderiv ${intList(fi.list)}) ${intList(gi.den)} = ${intList(gi.num)} := by decide`);
      }
      entry.statement = `d/dx f = g  ⇔  pderiv ${intList(fi.list)} = ${intList(gi.num)}`;
      return;
    }

    // --- integral: int f dx = F  becomes  pderiv F = f ---
    if (rel.lhs.t === 'int') {
      const F = toRF(dropConstant(rel.rhs));
      const f = toRF(rel.lhs.body);
      if (!F || !f || !isConst(F.den)) { entry.note = 'la capa Lean no cubre esta primitiva'; entry.kind = 'integral'; return; }
      const Fi = polyInts(F.num);
      const fi = rfInts(f);
      entry.kind = 'integral';
      if (fi.den.length === 1 && fi.den[0] === 1n) {
        emit(`theorem ${name} : Pz.pderiv ${intList(Fi.list)} = ${intList(fi.num)} := by decide`);
      } else {
        emit(`theorem ${name} : Pz.pmul (Pz.pderiv ${intList(Fi.list)}) ${intList(fi.den)} = ${intList(fi.num)} := by decide`);
      }
      entry.statement = `pderiv ${intList(Fi.list)} = ${intList(fi.num)}`;
      return;
    }

    // --- limit: lim x->a f = L  becomes  f ≡ p  and  p(a) = L ---
    if (rel.lhs.t === 'lim') {
      entry.kind = 'limit';
      if (rel.lhs.to.t !== 'num' || rel.lhs.to.v.d !== 1n) { entry.note = 'la capa Lean necesita un punto entero'; return; }
      const at = rel.lhs.to.v.n;
      const res = limitAt(rel.lhs.body, rel.lhs.to.v);
      const rhs = toRF(rel.rhs);
      if (!res || !rhs || !isConst(rhs.den)) { entry.note = 'la capa Lean no cubre este límite'; return; }
      const target = pEval(rhs.num, rat(0n));
      const A = rfInts({ num: res.num0, den: res.den0 });
      const B = rfInts({ num: res.num, den: res.den });
      emit(`theorem ${name}_forma : Pz.pmul ${intList(A.num)} ${intList(B.den)} = Pz.pmul ${intList(B.num)} ${intList(A.den)} := by decide`);
      emit(`theorem ${name} : Pz.peval ${intList(B.num)} ${negStr(at)} * ${negStr(target.d)} = Pz.peval ${intList(B.den)} ${negStr(at)} * ${negStr(target.n)} := by decide`);
      entry.statement = `la función coincide con ${intList(B.num)}/${intList(B.den)} y al evaluarla en ${at} da ${target.n}/${target.d}`;
      return;
    }

    // --- equation step: the next equation follows from the previous one ---
    const L = toRF(rel.lhs);
    const R = toRF(rel.rhs);
    if (!L || !R) { entry.note = 'la capa Lean no cubre esta expresión'; return; }
    const curLin = scaleLinear(linearForm(pSub(pMul(L.num, R.den), pMul(R.num, L.den))));
    const prevSrc = index > 0 ? stepSources[index - 1] : null;
    let prevLin = null;
    if (prevSrc) {
      try {
        const prevRel = parseStep(prevSrc);
        const PL = toRF(prevRel.lhs);
        const PR = toRF(prevRel.rhs);
        if (PL && PR) prevLin = scaleLinear(linearForm(pSub(pMul(PL.num, PR.den), pMul(PR.num, PL.den))));
      } catch { prevLin = null; }
    }
    const prevIsEquation = prevLin && !(prevLin[0] === 0n && prevLin[1] === 0n);

    if (mode === 'equation') {
      entry.kind = 'equation';
      if (!curLin) { entry.note = 'este paso no es lineal en x'; return; }
      if (!prevSrc) { entry.kind = 'given'; entry.note = 'primer paso: es el enunciado'; return; }
      if (!prevIsEquation) { entry.kind = 'given'; entry.note = 'el paso anterior no es una ecuación lineal'; return; }
      emit(`theorem ${name} (x : Int) (h : ${negStr(prevLin[0])} * x + ${negStr(prevLin[1])} = 0) : ${negStr(curLin[0])} * x + ${negStr(curLin[1])} = 0 := by omega`);
      entry.statement = `de ${prevLin[0]}x + ${prevLin[1]} = 0 se sigue ${curLin[0]}x + ${curLin[1]} = 0`;
      return;
    }

    if (curLin && prevIsEquation) {
      entry.kind = 'equation';
      emit(`theorem ${name} (x : Int) (h : ${negStr(prevLin[0])} * x + ${negStr(prevLin[1])} = 0) : ${negStr(curLin[0])} * x + ${negStr(curLin[1])} = 0 := by omega`);
      entry.statement = `de ${prevLin[0]}x + ${prevLin[1]} = 0 se sigue ${curLin[0]}x + ${curLin[1]} = 0`;
      return;
    }

    // --- identity: both sides equal as rational functions ---
    entry.kind = 'identity';
    const li = rfInts(L);
    const ri = rfInts(R);
    emit(`theorem ${name} : Pz.pmul ${intList(li.num)} ${intList(ri.den)} = Pz.pmul ${intList(ri.num)} ${intList(li.den)} := by decide`);
    entry.statement = `${intList(li.num)}/${intList(li.den)} = ${intList(ri.num)}/${intList(ri.den)}`;
  });

  return { code: lines.join('\n') + '\n', steps };
}

/** Scale a linear form to integers. */
function scaleLinear(lin) {
  if (!lin) return null;
  const [a, b] = lin;
  const gcd = (x, y) => { x = x < 0n ? -x : x; y = y < 0n ? -y : y; while (y) { [x, y] = [y, x % y]; } return x || 1n; };
  const l = (a.d * b.d) / gcd(a.d, b.d);
  return [a.n * (l / a.d), b.n * (l / b.d)];
}
