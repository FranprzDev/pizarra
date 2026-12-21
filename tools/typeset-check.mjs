import { chromium } from 'playwright';
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?dev=1&ts=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor && document.body.innerText.includes('kernel listo'), null, { timeout: 90000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: '/tmp/typeset.png' });
console.log('ok');
await b.close();
