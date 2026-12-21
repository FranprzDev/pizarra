import { session } from './lib.mjs';
await session('/tmp/segB', async (s) => {
  await s.boot();
  s.mark('despeje');
  await s.page.selectOption('select', { label: 'Despeje paso a paso' });
  await s.page.waitForTimeout(1500);
  await s.button('verificar todo');
  await s.settled(60000);
  s.mark('teorema');
  await s.selectCard(2);
  const summary = s.page.locator('summary', { hasText: 'ver el teorema' }).first();
  if (await summary.count()) { await summary.click(); await s.page.waitForTimeout(3000); }
  s.mark('borde');
  await s.page.selectOption('select', { label: 'Límite por factorización' });
  await s.page.waitForTimeout(1500);
  await s.page.locator('input[aria-label="nuevo paso"]').fill('');
  await s.focusComposer();
  await s.type('d/dx (sin(x)) = cos(x)');
  await s.button('agregar paso');
  await s.settled();
  await s.page.waitForTimeout(2500);
  s.mark('fin');
});
