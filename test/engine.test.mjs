import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStep } from '../src/engine/parse.js';
import { rat, pDeriv, pEval, pMul, pAdd, pToString } from '../src/engine/rat.js';
import { checkExact, limitAt } from '../src/engine/steps.js';

test('parser splits a step and keeps exact rationals', () => {
  const rel = parseStep('(x^2-4)/(x-2) = x+2');
  assert.equal(rel.lhs.t, 'div');
  assert.equal(rel.rhs.t, 'add');
  const num = parseStep('0.25 = 1/4');
  assert.equal(num.rhs.t, 'div');
});

test('parser rejects steps without an equals sign', () => {
  assert.throws(() => parseStep('x + 1'), /igualdad/);
});

test('polynomial arithmetic is exact', () => {
  const x = [rat(0n), rat(1n)];
  const p = pMul([rat(-4n), rat(0n), rat(1n)], x);
  assert.equal(pToString(p), 'x^3-4*x');
  assert.equal(pEval(pAdd(p, [rat(4n)]), rat(2n)).n, 4n);
  assert.equal(pDeriv(p).length, 3);
});

test('identity steps: true ones pass, false ones fail', () => {
  const good = checkExact('(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)');
  assert.equal(good.ok, true);
  assert.deepEqual(good.domain, ['2']);
  const bad = checkExact('(x+2) = (x+3)');
  assert.equal(bad.ok, false);
});

test('derivative steps', () => {
  assert.equal(checkExact('d/dx (x^3-3x^2+2x) = 3x^2-6x+2').ok, true);
  assert.equal(checkExact('d/dx (x^3-3x^2+2x) = 3x^2-6x+3').ok, false);
});

test('integral steps are checked by differentiating the answer', () => {
  assert.equal(checkExact('int (3x^2+2x) dx = x^3+x^2+C').ok, true);
  assert.equal(checkExact('int (3x^2+2x) dx = x^3+x^2').ok, true);
  assert.equal(checkExact('int (3x^2+2x) dx = x^3+x').ok, false);
});

test('limits, including the removable singularity', () => {
  assert.equal(checkExact('lim x->2 (x+2) = 4').ok, true);
  assert.equal(checkExact('lim x->2 (x^2-4)/(x-2) = 4').ok, true);
  assert.equal(checkExact('lim x->2 (x^2-4)/(x-2) = 5').ok, false);
  const res = limitAt(parseStep('lim x->2 (x^2-4)/(x-2) = 4').lhs.body, rat(2n));
  assert.equal(res.value.n, 4n);
});

test('equation steps keep the same solution', () => {
  assert.equal(checkExact('2x = 4', '2x+3 = 7').ok, true);
  assert.equal(checkExact('x = 2', '2x = 4').ok, true);
  const wrong = checkExact('2x = 5', '2x+3 = 7');
  assert.equal(wrong.ok, false);
  assert.match(wrong.message, /no es equivalente/);
});

test('a true step that does not follow from the previous one is not green', () => {
  const jumps = checkExact('x^2-1 = (x-1)(x+1)', '(x-2)(x+2)/(x-2) = x+2');
  assert.equal(jumps.ok, false);
  assert.equal(jumps.kind, 'discontinuo');
  assert.match(jumps.message, /no se sigue del paso anterior/);
  // The step that does follow keeps passing.
  assert.equal(checkExact('(x-2)(x+2)/(x-2) = x+2', '(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)').ok, true);
});

test('an equation rewritten by a constant factor is the same equation', () => {
  const same = checkExact('(x-2)(x+2) = 0', 'x^2-4 = 0');
  assert.equal(same.ok, true);
  assert.equal(same.kind, 'equation');
});
