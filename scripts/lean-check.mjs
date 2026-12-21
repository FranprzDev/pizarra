// Generate the Lean file for a fixture exercise, run the real Lean binary on it,
// and report which steps the kernel accepted. Used by CI and by `npm run test:lean`.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLeanFile } from '../src/lean/codegen.js';

const fixtures = [
  {
    name: 'limit by factoring',
    mode: 'auto',
    steps: ['(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)', '(x-2)(x+2)/(x-2) = x+2', 'lim x->2 (x+2) = 4'],
    expect: [true, true, true],
  },
  {
    name: 'derivative and integral',
    mode: 'auto',
    steps: ['d/dx (x^3-3x^2+2x) = 3x^2-6x+2', 'int (3x^2+2x) dx = x^3+x^2+C'],
    expect: [true, true],
  },
  {
    name: 'a wrong step is rejected by the kernel',
    mode: 'auto',
    steps: ['(x+2) = (x+3)', 'd/dx (x^3) = 3x^2'],
    expect: [false, true],
  },
  {
    name: 'solving a linear equation',
    mode: 'equation',
    steps: ['2x+3 = 7', '2x = 4', 'x = 2'],
    expect: [true, true, true],
  },
];

const dir = mkdtempSync(join(tmpdir(), 'pizarra-lean-'));
let failures = 0;

for (const fixture of fixtures) {
  const { code, steps } = buildLeanFile(fixture.steps, { mode: fixture.mode });
  const file = join(dir, `${fixture.name.replace(/\W+/g, '-')}.lean`);
  writeFileSync(file, code);
  let output = '';
  let ok = true;
  try {
    execFileSync('lean', [file], { encoding: 'utf8', stdio: 'pipe' });
  } catch (err) {
    ok = false;
    output = `${err.stdout || ''}${err.stderr || ''}`;
  }
  const errorLines = new Set(
    output
      .split('\n')
      .map((l) => /^.*?:(\d+):\d+: error/.exec(l))
      .filter(Boolean)
      .map((m) => Number(m[1])),
  );
  const got = steps.map((step) => {
    if (!step.theorems.length) return true;
    const start = step.line;
    const end = start + step.theorems.length - 1;
    for (let line = start; line <= end; line++) if (errorLines.has(line)) return false;
    return true;
  });
  const match = got.every((value, i) => value === fixture.expect[i]);
  if (!match) failures++;
  console.log(`${match ? 'ok  ' : 'FAIL'} ${fixture.name}: kernel accepted ${got.filter(Boolean).length}/${got.length}`);
  if (!match) console.log(`     expected ${JSON.stringify(fixture.expect)} got ${JSON.stringify(got)}\n${output}`);
}

process.exit(failures ? 1 : 0);
