import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?draw=' + Date.now() + '&dev=1', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor && document.body.innerText.includes('kernel listo'), null, { timeout: 90000 });
await page.waitForTimeout(1500);
await page.keyboard.press('d');
async function stroke(points) {
  await page.mouse.move(points[0][0], points[0][1]);
  await page.mouse.down();
  for (const [x, y] of points.slice(1)) await page.mouse.move(x, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(120);
}
const Y = 640;
// X
await stroke([[700, Y - 30], [740, Y + 30]]);
await stroke([[740, Y - 30], [700, Y + 30]]);
// =
await stroke([[770, Y - 10], [810, Y - 10]]);
await stroke([[770, Y + 12], [810, Y + 12]]);
// 2
await stroke([[845, Y - 20], [865, Y - 28], [880, Y - 16], [878, Y + 2], [848, Y + 28], [884, Y + 28]]);
const t0 = Date.now();
await page.waitForFunction(() => document.body.innerText.includes('entendí') || document.body.innerText.includes('no pude leer'), null, { timeout: 60000 }).catch(() => {});
console.log('reading after', Math.round((Date.now() - t0) / 1000), 's');
const bar = await page.evaluate(() => {
  const el = [...document.querySelectorAll('div')].find((d) => /entendí|no pude leer|leyendo el trazo/.test(d.textContent) && d.className === 'reading');
  return el ? el.innerText.replace(/\n/g, ' ') : 'no bar';
});
console.log('bar:', bar);
const btn = page.locator('button', { hasText: 'verificar este paso' }).first();
if (await btn.count()) {
  await btn.click();
  await page.waitForTimeout(9000);
  console.log('cards:', await page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((s) => s.type === 'step').map((s) => s.props.text + ' [' + s.props.status + ']').join(' ; ')));
}
await page.screenshot({ path: '/tmp/draw-test.png' });
await browser.close();
