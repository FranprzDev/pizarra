import { session } from '../rec/lib.mjs';

await session('/tmp/take7', async (s) => {
  const p = s.page;
  await s.boot();
  await p.waitForTimeout(800);
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(600);
  s.mark('edge-start');
  await p.keyboard.press('v');
  const pt = await p.evaluate(() => {
    const ed = window.__pizarraEditor;
    const shape = ed.getCurrentPageShapes().filter((x) => x.type === 'step')[2];
    const b = ed.getShapePageBounds(shape.id);
    const q = ed.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const rect = ed.getContainer().getBoundingClientRect();
    return { x: rect.left + q.x, y: rect.top + q.y };
  });
  await p.mouse.move(pt.x, pt.y, { steps: 16 });
  await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up();
  await p.waitForTimeout(1200);
  await p.locator('summary', { hasText: 'ver el teorema' }).first().click();
  await p.waitForTimeout(2000);
  const pre = p.locator('.theorem pre');
  console.log('pre box:', await pre.boundingBox(), 'scroll:', await pre.evaluate((el) => [el.scrollWidth, el.clientWidth]));
  await p.waitForTimeout(12000);
  s.mark('fin');
});
