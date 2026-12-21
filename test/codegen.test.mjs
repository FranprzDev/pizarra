import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLeanFile } from '../src/lean/codegen.js';

test('every supported step becomes one Lean theorem', () => {
  const steps = [
    '(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)',
    'd/dx (x^3-3x^2+2x) = 3x^2-6x+2',
    'int (3x^2+2x) dx = x^3+x^2+C',
    'lim x->2 (x+2) = 4',
  ];
  const { code, steps: meta } = buildLeanFile(steps);
  assert.match(code, /namespace Pz/);
  assert.equal(meta.length, 4);
  for (const step of meta) {
    assert.ok(step.theorems.length >= 1, `step ${step.index} produced no theorem`);
    assert.ok(step.line > 0);
  }
  assert.match(code, /theorem paso_1 : Pz\.pmul/);
  assert.match(code, /theorem paso_2 : Pz\.pderiv/);
});

test('equation exercises chain the previous equation as a hypothesis', () => {
  const { code, steps } = buildLeanFile(['2x+3 = 7', '2x = 4', 'x = 2'], { mode: 'equation' });
  assert.equal(steps[0].kind, 'given');
  assert.match(code, /theorem paso_2 \(x : Int\) \(h : 2 \* x \+ \(-4\) = 0\)/);
  assert.match(code, /:= by omega/);
});

test('unsupported steps are reported instead of silently passing', () => {
  const { steps } = buildLeanFile(['sin(x) = sin(x)']);
  assert.equal(steps[0].theorems.length, 0);
  assert.match(steps[0].note, /no cubre/);
});
