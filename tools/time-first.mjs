import { chromium } from 'playwright';
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const t0 = Date.now();
await page.goto('https://pizarra.franutn23.workers.dev/?dev=1&t=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor, null, { timeout: 60000 });
await page.waitForTimeout(500);
await page.locator('button', { hasText: 'teclado' }).first().click();
await page.locator('input[aria-label="nuevo paso"]').fill('lim x->3 (x^2+1) = 10');
await page.locator('button', { hasText: 'agregar' }).first().click();
const seen = [];
for (let i = 0; i < 40; i++) {
  const st = await page.evaluate(() => {
    const s = window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step');
    const last = s[s.length - 1];
    return last ? last.props.status : 'none';
  });
  if (!seen.length || seen[seen.length - 1][0] !== st) seen.push([st, ((Date.now() - t0) / 1000).toFixed(1)]);
  if (st === 'ok' || st === 'fail' || st === 'exact') { if (seen.length > 1) break; }
  await page.waitForTimeout(500);
}
console.log('kernel state:', await page.evaluate(() => document.body.innerText.includes('kernel listo') ? 'listo' : 'arrancando'));
console.log('status timeline:', seen.map(([s, t]) => `${t}s ${s}`).join(' -> '));
await b.close();
