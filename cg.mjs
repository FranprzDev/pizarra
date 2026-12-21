import { buildLeanFile } from './src/lean/codegen.js';
const steps = ['2x+3 = 7', '2x = 4', 'x = 2'];
for (const mode of ['linear', 'equation', undefined]) {
  try {
    const out = buildLeanFile(steps, mode ? { mode } : {});
    console.log('mode=' + mode, JSON.stringify(out.steps.map((s) => ({ kind: s.kind, n: s.theorems.length, note: s.note }))));
    if (mode === 'linear') console.log(out.code.split('\n').filter((l) => l.startsWith('theorem')).join('\n'));
  } catch (e) { console.log('mode=' + mode, 'ERR', e.message); }
}
