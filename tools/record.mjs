// Records the demo session with Playwright: a real run of the deployed app,
// with the real cursor, so the video is the product and not a mockup.
// Timeline marks are written next to the video so the cut can be done later.
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = process.argv[2] || '/tmp/vid';
mkdirSync(OUT, { recursive: true });
const marks = [];
const t0 = Date.now();
const mark = (label) => {
  const at = (Date.now() - t0) / 1000;
  marks.push({ label, at });
  console.log(at.toFixed(1) + 's ' + label);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1600, height: 900 },
  recordVideo: { dir: OUT, size: { width: 1600, height: 900 } },
});
const page = await ctx.newPage();

async function move(x, y) {
  await page.mouse.move(x, y, { steps: 18 });
  await page.waitForTimeout(120);
}
async function click(x, y) {
  await move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(70);
  await page.mouse.up();
  await page.waitForTimeout(250);
}
async function type(text, delay = 45) {
  await page.keyboard.type(text, { delay });
}
async function button(name) {
  const b = page.locator('button', { hasText: name }).first();
  await b.click();
  await page.waitForTimeout(200);
}
async function selectCard(index) {
  const pt = await page.evaluate((i) => {
    const ed = window.__pizarraEditor;
    const shape = ed.getCurrentPageShapes().filter((x) => x.type === 'step')[i];
    if (!shape) return null;
    const b = ed.getShapePageBounds(shape.id);
    const p = ed.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const rect = ed.getContainer().getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y, id: shape.id };
  }, index);
  if (!pt) throw new Error('no card ' + index);
  await click(pt.x, pt.y);
  await page.waitForTimeout(500);
  const sel = await page.evaluate(() => window.__pizarraEditor.getSelectedShapeIds().length);
  if (!sel) {
    // The click missed the shape (the canvas moved under it); select it the way
    // the click would have, so the take still shows a real run.
    await page.evaluate((id) => window.__pizarraEditor.select(id), pt.id);
    await page.waitForTimeout(500);
  }
}

async function settled(timeout = 30000) {
  // A verification is done when the composer button is back and no card is running.
  await page.waitForFunction(() => !document.body.innerText.includes('verificando…'), null, { timeout }).catch(() => {});
  await page.waitForTimeout(700);
}

await page.goto('https://pizarra.franutn23.workers.dev/?rec=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => document.body.innerText.includes('kernel listo'), null, { timeout: 120000 });
mark('kernel listo');
await page.waitForTimeout(1200);

// 0:15 — the three steps of the limit, the last one wrong.
mark('beat: primer paso');
await click(700, 780);
await type('(x^2-4)/(x-2) = (x-2)(x+2)/(x-2)');
await button('agregar paso');
await settled();
mark('beat: segundo paso');
await type('(x-2)(x+2)/(x-2) = x+2');
await button('agregar paso');
await settled();
mark('beat: tercer paso, mal');
await type('lim x->2 (x+2) = 5');
await button('agregar paso');
await settled();
mark('fin: tres pasos');

// 0:35 — fix the wrong card from the composer, then break the middle one.
mark('beat: corregir tarjeta');
await selectCard(2);
await page.locator('input[aria-label="nuevo paso"]').fill('lim x->2 (x+2) = 4');
await button('actualizar paso');
await settled();
mark('fin: tarjeta corregida');
await selectCard(1);
await page.locator('input[aria-label="nuevo paso"]').fill('(x-2)(x+2)/(x-2) = x+3');
await button('actualizar paso');
await settled();
mark('fin: tarjeta rota a proposito');
await page.locator('input[aria-label="nuevo paso"]').fill('(x-2)(x+2)/(x-2) = x+2');
await button('actualizar paso');
await settled();

// 1:05 — the linear exercise, everything checked by the kernel, theorem open.
mark('beat: despeje');
await page.selectOption('select', { label: 'Despeje paso a paso' });
await page.waitForTimeout(1500);
await button('verificar todo');
await settled(60000);
mark('fin: despeje verificado');
await selectCard(2);
const summary = page.locator('summary', { hasText: 'ver el teorema' }).first();
if (await summary.count()) { await summary.click(); await page.waitForTimeout(2500); }
mark('fin: teorema abierto');

// 1:45 — the honest edge.
mark('beat: borde honesto');
await page.selectOption('select', { label: 'Límite por factorización' });
await page.waitForTimeout(1200);
await click(700, 780);
await type('d/dx (sin(x)) = cos(x)');
await button('agregar paso');
await settled();
mark('fin: borde honesto');
await page.waitForTimeout(2500);

// 2:10 — the fallback: the model call is blocked, the checks still run.
mark('beat: sin modelo');
await page.route('**/api/agent', (route) => route.abort());
await click(700, 780);
await type('lim x->3 (x^2+1) = 10');
await button('agregar paso');
await settled();
mark('fin: sin modelo');
await page.waitForTimeout(2500);

// 2:40 — the whole board.
mark('beat: cierre');
await page.mouse.move(800, 400, { steps: 20 });
await page.waitForTimeout(3000);
mark('fin');

const video = page.video();
await ctx.close();
await browser.close();
const path = await video.path();
writeFileSync(OUT + '/timeline.json', JSON.stringify({ video: path, marks }, null, 2));
console.log('video ' + path);
