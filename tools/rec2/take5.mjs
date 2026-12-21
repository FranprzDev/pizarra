import { session } from '../rec/lib.mjs';

// The model call is cut off for this take: the app has to keep checking with
// the checkers alone, and the trace has to say so.
await session('/tmp/take5', async (s) => {
  const p = s.page;
  await p.route('**/api/agent', (route) => route.abort('failed'));
  await s.boot();
  await p.waitForTimeout(1200);
  s.mark('beat-nomodel');
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(3000);
  console.log('cards:', await p.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + ']').join(' ; ')));
  console.log('panel:', (await p.locator('aside.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 500));
  s.mark('seleccion');
  const pt = await p.evaluate(() => {
    const ed = window.__pizarraEditor;
    const shape = ed.getCurrentPageShapes().filter((x) => x.type === 'step')[1];
    const b = ed.getShapePageBounds(shape.id);
    const q = ed.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const rect = ed.getContainer().getBoundingClientRect();
    return { x: rect.left + q.x, y: rect.top + q.y };
  });
  await p.mouse.move(pt.x, pt.y, { steps: 16 });
  await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up();
  await p.waitForTimeout(1200);
  const box = await p.locator('aside.panel').boundingBox();
  if (box) { await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); for (let k = 0; k < 4; k++) { await p.mouse.wheel(0, 70); await p.waitForTimeout(900); } }
  await p.waitForTimeout(9000);
  console.log('panel2:', (await p.locator('aside.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 600));
  s.mark('fin');
});
