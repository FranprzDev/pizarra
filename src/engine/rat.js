// Exact rational numbers and dense polynomials over them.
// Everything here is BigInt: no floats anywhere in the verification path.

const abs = (v) => (v < 0n ? -v : v);

function gcd(a, b) {
  a = abs(a); b = abs(b);
  while (b) { const t = a % b; a = b; b = t; }
  return a;
}

/** Rational number: n/d with d > 0 and gcd(n,d) = 1. */
export function rat(n, d = 1n) {
  if (d === 0n) throw new Error('division by zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

export const ZERO = rat(0n);
export const ONE = rat(1n);

export const rAdd = (a, b) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const rSub = (a, b) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const rMul = (a, b) => rat(a.n * b.n, a.d * b.d);
export const rDiv = (a, b) => { if (b.n === 0n) throw new Error('division by zero'); return rat(a.n * b.d, a.d * b.n); };
export const rNeg = (a) => ({ n: -a.n, d: a.d });
export const rEq = (a, b) => a.n === b.n && a.d === b.d;
export const rIsZero = (a) => a.n === 0n;
export const rIsInt = (a) => a.d === 1n;
export const rStr = (a) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);

/** Polynomial: dense coefficient array, index = degree, no trailing zeros. */
export const pZero = () => [];
export const pConst = (r) => (rIsZero(r) ? [] : [r]);
export const pIsZero = (p) => p.length === 0;
export const pDeg = (p) => p.length - 1;
export const pCopy = (p) => p.slice();

export function pTrim(p) {
  let n = p.length;
  while (n > 0 && rIsZero(p[n - 1])) n--;
  return p.slice(0, n);
}

export function pAdd(a, b) {
  const out = new Array(Math.max(a.length, b.length)).fill(ZERO);
  for (let i = 0; i < out.length; i++) {
    out[i] = rAdd(a[i] || ZERO, b[i] || ZERO);
  }
  return pTrim(out);
}

export const pNeg = (p) => p.map(rNeg);
export const pSub = (a, b) => pAdd(a, pNeg(b));

export function pMul(a, b) {
  if (!a.length || !b.length) return [];
  const out = new Array(a.length + b.length - 1).fill(ZERO);
  for (let i = 0; i < a.length; i++) {
    if (rIsZero(a[i])) continue;
    for (let j = 0; j < b.length; j++) out[i + j] = rAdd(out[i + j], rMul(a[i], b[j]));
  }
  return pTrim(out);
}

export function pPow(p, e) {
  let out = [ONE];
  for (let i = 0; i < e; i++) out = pMul(out, p);
  return pTrim(out);
}

export function pScale(p, r) {
  return pTrim(p.map((c) => rMul(c, r)));
}

/** p(x) with x rational. */
export function pEval(p, x) {
  let acc = ZERO;
  for (let i = p.length - 1; i >= 0; i--) acc = rAdd(rMul(acc, x), p[i]);
  return acc;
}

export function pDeriv(p) {
  if (p.length < 2) return [];
  const out = [];
  for (let i = 1; i < p.length; i++) out.push(rMul(p[i], rat(BigInt(i))));
  return pTrim(out);
}

/** Divide p by (x - a). Returns { q, r } with p = q*(x-a) + r, r rational. */
export function pDivLinear(p, a) {
  const n = p.length;
  if (n === 0) return { q: [], r: ZERO };
  const q = new Array(n - 1).fill(ZERO);
  let carry = p[n - 1];
  for (let i = n - 2; i >= 0; i--) {
    q[i] = carry;
    carry = rAdd(p[i], rMul(carry, a));
  }
  return { q: pTrim(q), r: carry };
}

export function pToString(p, v = 'x') {
  if (!p.length) return '0';
  const parts = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i];
    if (rIsZero(c)) continue;
    const sign = c.n < 0n ? '-' : parts.length ? '+' : '';
    const mag = rStr({ n: abs(c.n), d: c.d });
    const coef = rEq({ n: abs(c.n), d: c.d }, ONE) && i > 0 ? '' : mag;
    const pow = i === 0 ? '' : i === 1 ? v : `${v}^${i}`;
    const mul = coef && pow ? '*' : '';
    parts.push(`${sign}${coef}${mul}${pow}`);
  }
  return parts.join('') || '0';
}

/** Scale a polynomial so every coefficient is an integer. Returns {coeffs, scale}. */
export function pToInts(p) {
  let l = 1n;
  for (const c of p) l = (l * c.d) / gcd(l, c.d);
  return { coeffs: p.map((c) => c.n * (l / c.d)), scale: l };
}

/** Every rational root of p, as exact rationals (rational root theorem). */
export function pRationalRoots(p) {
  const { coeffs } = pToInts(p);
  if (coeffs.length < 2) return [];
  const lead = coeffs[coeffs.length - 1];
  const c0 = coeffs[0];
  if (c0 === 0n) return [ZERO, ...pRationalRoots(pTrim(p.slice(1)))];
  const divs = (v) => {
    v = abs(v);
    const out = [];
    for (let i = 1n; i * i <= v; i++) if (v % i === 0n) { out.push(i); if (i * i !== v) out.push(v / i); }
    return out;
  };
  const roots = [];
  for (const pn of divs(c0)) for (const qd of divs(lead)) {
    for (const s of [1n, -1n]) {
      const cand = rat(s * pn, qd);
      if (rIsZero(pEval(p, cand))) roots.push(cand);
    }
  }
  return roots;
}
