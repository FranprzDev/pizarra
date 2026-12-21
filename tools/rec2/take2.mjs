import { session } from '../rec/lib.mjs';

await session('/tmp/take6', async (s) => {
  const p = s.page;
  const stroke = async (pts) => {
    await p.mouse.move(pts[0][0], pts[0][1]);
    await p.mouse.down();
    for (const [x, y] of pts.slice(1)) await p.mouse.move(x, y, { steps: 14 });
    await p.mouse.up();
    await p.waitForTimeout(200);
  };
  const cards = () => p.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + ']').join(' ; '));
  const panelText = async () => (await p.locator('aside.panel').innerText()).replace(/\n+/g, ' | ');
  const selectStep = async (i) => {
    const pt = await p.evaluate((idx) => {
      const ed = window.__pizarraEditor;
      const shape = ed.getCurrentPageShapes().filter((x) => x.type === 'step')[idx];
      if (!shape) return null;
      const b = ed.getShapePageBounds(shape.id);
      const q = ed.pageToScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
      const rect = ed.getContainer().getBoundingClientRect();
      return { x: rect.left + q.x, y: rect.top + q.y, id: shape.id };
    }, i);
    if (!pt) throw new Error('no card ' + i);
    await p.mouse.move(pt.x, pt.y, { steps: 16 });
    await p.waitForTimeout(200);
    await p.mouse.down();
    await p.waitForTimeout(80);
    await p.mouse.up();
    await p.waitForTimeout(900);
    const n = await p.evaluate(() => window.__pizarraEditor.getSelectedShapeIds().length);
    if (!n) {
      await p.evaluate((id) => window.__pizarraEditor.select(id), pt.id);
      await p.waitForTimeout(900);
    }
    return p.evaluate(() => window.__pizarraEditor.getSelectedShapeIds().length);
  };
  const scrollPanel = async (times, dy) => {
    const box = await p.locator('aside.panel').boundingBox();
    if (!box) return;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let k = 0; k < times; k++) { await p.mouse.wheel(0, dy); await p.waitForTimeout(700); }
  };
  const addTyped = async (text) => {
    await p.evaluate(() => { try { window.__pizarraEditor.selectNone(); } catch (e) { /* noop */ } });
    await p.waitForTimeout(600);
    if (!(await p.locator('input[aria-label="nuevo paso"]').count())) {
      await p.locator('button[title="escribir con teclado"]').click();
      await p.waitForTimeout(700);
    }
    const add = p.locator('button', { hasText: /^(agregar|actualizar)$/ }).first();
    if ((await add.innerText()).trim() !== 'agregar') throw new Error('composer would update a card');
    await p.locator('input[aria-label="nuevo paso"]').click();
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await p.waitForTimeout(300);
    if ((await p.locator('input[aria-label="nuevo paso"]').inputValue()) !== '') throw new Error('composer not empty');
    await s.type(text);
    await p.waitForTimeout(500);
    await add.click();
    await s.settled(40000);
  };

  await s.boot();
  await p.waitForTimeout(1000);
  s.mark('beat-hook');
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(8000);
  console.log('cards-hook:', await cards());
  s.mark('beat-tools');

  await p.keyboard.press('Escape');
  await p.keyboard.press('v');
  await p.waitForTimeout(400);
  const sel = await selectStep(2);
  console.log('selected cards:', sel);
  await p.waitForTimeout(1500);
  await scrollPanel(6, 90);
  await p.waitForTimeout(1500);
  await scrollPanel(2, -90);
  await p.waitForTimeout(3500);
  console.log('panel-tools:', (await panelText()).slice(0, 800));
  s.mark('beat-pen');

  await p.selectOption('select', 'despeje');
  await p.waitForTimeout(1400);
  await p.keyboard.press('d');
  const Y = 620;
  await stroke([[500, Y - 30], [530, Y - 45], [550, Y - 30], [548, Y - 5], [510, Y + 35], [555, Y + 35]]);
  await stroke([[610, Y - 10], [660, Y - 10], [710, Y - 10]]);
  await stroke([[610, Y + 20], [660, Y + 20], [710, Y + 20]]);
  await stroke([[770, Y - 45], [795, Y - 20], [820, Y + 10], [850, Y + 45]]);
  await stroke([[850, Y - 45], [825, Y - 20], [800, Y + 10], [770, Y + 45]]);
  await p.waitForFunction(() => {
    const bar = document.querySelector('.reading');
    return bar && !bar.innerText.includes('leyendo');
  }, null, { timeout: 60000 });
  await p.waitForTimeout(2400);
  console.log('bar:', (await p.evaluate(() => document.querySelector('.reading').innerText)).replace(/\n/g, ' | '));
  await p.locator('.reading button', { hasText: 'verificar este paso' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(5500);
  console.log('cards-pen:', await cards());
  s.mark('beat-reject');

  await p.selectOption('select', 'limite');
  await p.waitForTimeout(1400);
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await addTyped('(x-1)/(x-1) = 1');
  await p.waitForTimeout(7000);
  console.log('cards-reject:', await cards());
  s.mark('beat-edge');

  // re-verify the closing line so the panel shows its own trace, then the theorem
  await p.evaluate(() => { try { window.__pizarraEditor.selectNone(); } catch (e) { /* noop */ } });
  await p.waitForTimeout(500);
  await p.keyboard.press('v');
  await p.waitForTimeout(300);
  await selectStep(2);
  await p.waitForTimeout(800);
  await p.locator('button', { hasText: 'verificar este paso con Lean' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(1200);
  s.mark('beat-edge');

  const openTheorem = p.locator('summary', { hasText: 'ver el teorema' }).first();
  if (await openTheorem.count()) {
    await openTheorem.click();
    await p.waitForTimeout(1800);
  }
  await scrollPanel(3, 70);
  await p.waitForTimeout(9000);
  console.log('panel-edge:', (await panelText()).slice(0, 900));
  s.mark('beat-close');
  await p.waitForTimeout(9000);
  s.mark('fin');
});
