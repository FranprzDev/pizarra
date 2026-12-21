import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?dbg2=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor, null, { timeout: 60000 });
console.log('bundle:', await page.evaluate(() => [...document.querySelectorAll('script')].map((s) => s.src).join(',')));
await page.waitForTimeout(1500);
await page.keyboard.press('d');
await page.mouse.move(700, 620); await page.mouse.down();
for (const [x, y] of [[720, 660], [740, 620]]) await page.mouse.move(x, y, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(800);
console.log('hasGetSvg:', await page.evaluate(() => typeof window.__pizarraEditor.getSvg));
const out = await page.evaluate(async () => {
  const ed = window.__pizarraEditor;
  const ids = ed.getCurrentPageShapes().filter((s) => s.type === 'draw').map((s) => s.id);
  try {
    const r = await ed.getSvg(ids, { background: false, padding: 24 });
    return 'getSvg ok, svg=' + (r && r.svg ? r.svg.outerHTML.length : 'null');
  } catch (e) { return 'getSvg threw: ' + e.message; }
});
console.log(out);
console.log('bar:', await page.evaluate(() => { const el = document.querySelector('.reading'); return el ? el.innerText.replace(/\n/g, ' ') : 'none'; }));
await browser.close();
