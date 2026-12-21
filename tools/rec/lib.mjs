import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

export async function session(outDir, body) {
  mkdirSync(outDir, { recursive: true });
  const marks = [];
  const t0 = Date.now();
  const mark = (label) => {
    const at = (Date.now() - t0) / 1000;
    marks.push({ label, at });
    console.log(at.toFixed(1) + 's ' + label);
  };
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: outDir, size: { width: 1600, height: 900 } } });
  const page = await ctx.newPage();
  const api = {
    page, mark,
    async move(x, y) { await page.mouse.move(x, y, { steps: 18 }); await page.waitForTimeout(120); },
    async click(x, y) { await api.move(x, y); await page.mouse.down(); await page.waitForTimeout(70); await page.mouse.up(); await page.waitForTimeout(250); },
    async type(text) { await page.keyboard.type(text, { delay: 45 }); },
    async focusComposer() { await page.locator('input[aria-label="nuevo paso"]').click(); await page.waitForTimeout(200); },
    async button(name) { await page.locator('button', { hasText: name }).first().click(); await page.waitForTimeout(200); },
    async settled(timeout = 30000) {
      await page.waitForFunction(() => !document.body.innerText.includes('verificando…'), null, { timeout }).catch(() => {});
      await page.waitForTimeout(700);
    },
    async selectCard(index) {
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
      await api.click(pt.x, pt.y);
      await page.waitForTimeout(500);
      const sel = await page.evaluate(() => window.__pizarraEditor.getSelectedShapeIds().length);
      if (!sel) { await page.evaluate((id) => window.__pizarraEditor.select(id), pt.id); await page.waitForTimeout(500); }
    },
    async boot() {
      await page.goto('https://pizarra.franutn23.workers.dev/?rec=' + Date.now() + '&dev=1', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.body.innerText.includes('kernel listo'), null, { timeout: 90000 });
      mark('kernel listo');
      await page.waitForTimeout(1200);
      // tldraw moves the camera on its own during a session; the take keeps a
      // fixed framing so every shot is readable. Same app, same actions.
      await page.evaluate(() => {
        const lock = () => { try { window.__pizarraEditor.setCamera({ x: 0, y: 0, z: 0.9 }); } catch (e) { /* ignore */ } };
        lock();
        window.__lockCam = setInterval(lock, 200);
      });
      await page.waitForTimeout(600);
    },
  };
  await body(api);
  const video = page.video();
  await ctx.close();
  await browser.close();
  const path = await video.path();
  writeFileSync(outDir + '/timeline.json', JSON.stringify({ video: path, marks }, null, 2));
  console.log('video ' + path);
}
