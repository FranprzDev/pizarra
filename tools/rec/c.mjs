import { session } from './lib.mjs';
await session('/tmp/segC', async (s) => {
  await s.boot();
  s.mark('sin modelo');
  await s.page.route('**/api/agent', (route) => route.abort());
  await s.focusComposer();
  await s.type('lim x->3 (x^2+1) = 10');
  await s.button('agregar paso');
  await s.settled();
  await s.page.waitForTimeout(2500);
  s.mark('cierre');
  await s.page.mouse.move(800, 380, { steps: 20 });
  await s.page.waitForTimeout(3500);
  s.mark('fin');
});
