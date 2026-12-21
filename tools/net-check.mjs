import { chromium } from 'playwright';
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on('response', async (r) => {
  if (r.url().includes('/api/agent')) {
    let body = '';
    try { body = (await r.text()).slice(0, 220); } catch {}
    console.log('RESP', r.status(), body.replace(/\n/g, ' '));
  }
});
await page.goto('https://pizarra.franutn23.workers.dev/?dev=1&n=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor && document.body.innerText.includes('kernel listo'), null, { timeout: 90000 });
await page.waitForTimeout(800);
await page.locator('button', { hasText: 'teclado' }).first().click();
await page.locator('input[aria-label="nuevo paso"]').fill('lim x->3 (x^2+1) = 10');
await page.locator('button', { hasText: 'agregar' }).first().click();
await page.waitForTimeout(14000);
await b.close();
