import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?dbg3=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor, null, { timeout: 60000 });
await page.waitForTimeout(1200);
await page.keyboard.press('d');
await page.mouse.move(700, 620); await page.mouse.down();
for (const [x, y] of [[720, 660], [740, 620]]) await page.mouse.move(x, y, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(800);
console.log(await page.evaluate(async () => {
  const ed = window.__pizarraEditor;
  const shapes = ed.getCurrentPageShapes().filter((s) => s.type === 'draw');
  const out = [];
  out.push('n=' + shapes.length + ' props=' + JSON.stringify(Object.keys(shapes[0]?.props || {})));
  try { const r = await ed.getSvg(shapes, { background: false, padding: 24 }); out.push('shapes->' + (r?.svg ? 'ok ' + r.svg.outerHTML.length : 'null')); } catch (e) { out.push('shapes threw ' + e.message); }
  try { const r2 = await ed.getSvg(shapes.map((s) => s.id)); out.push('ids->' + (r2?.svg ? 'ok' : 'null')); } catch (e) { out.push('ids threw ' + e.message); }
  const seg = shapes[0]?.props?.segments?.[0];
  out.push('seg=' + (seg ? seg.type + ' pts=' + seg.points.length : 'none'));
  return out.join(' | ');
}));
await browser.close();
