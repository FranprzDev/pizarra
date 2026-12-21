import { session } from '../rec/lib.mjs';

await session('/tmp/take1', async (s) => {
  const p = s.page;
  const stroke = async (pts) => {
    await p.mouse.move(pts[0][0], pts[0][1]);
    await p.mouse.down();
    for (const [x, y] of pts.slice(1)) await p.mouse.move(x, y, { steps: 14 });
    await p.mouse.up();
    await p.waitForTimeout(200);
  };
  const cards = () => p.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + '] ' + (x.props.detail || '')).join(' ; '));
  const panelText = async () => (await p.locator('aside.panel').innerText()).replace(/\n+/g, ' | ');
  const scrollPanel = async (times, dy) => {
    const box = await p.locator('aside.panel').boundingBox();
    if (!box) return;
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < times; i++) { await p.mouse.wheel(0, dy); await p.waitForTimeout(800); }
  };
  const addTyped = async (text) => {
    await p.evaluate(() => { try { window.__pizarraEditor.selectNone(); } catch (e) { /* noop */ } });
    await p.waitForTimeout(500);
    if (!(await p.locator('input[aria-label="nuevo paso"]').count())) {
      await p.locator('button[title="escribir con teclado"]').click();
      await p.waitForTimeout(600);
    }
    const add = p.locator('button', { hasText: /^(agregar|actualizar)$/ }).first();
    const label = await add.innerText();
    if (label.trim() !== 'agregar') throw new Error('composer would update a card: ' + label);
    await p.locator('input[aria-label="nuevo paso"]').click();
    await p.waitForTimeout(400);
    await s.type(text);
    await p.waitForTimeout(500);
    await add.click();
    await s.settled(40000);
  };

  await s.boot();
  await p.waitForTimeout(1200);
  s.mark('beat-hook');

  // hook: the chain verifying on its own
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(7500);
  console.log('cards-hook:', await cards());
  s.mark('beat-pen');

  // pen: the student writes the answer by hand
  await p.selectOption('select', 'despeje');
  await p.waitForTimeout(1500);
  await p.keyboard.press('d');
  const Y = 620;
  await stroke([[500, Y - 30], [530, Y - 45], [550, Y - 30], [548, Y - 5], [510, Y + 35], [555, Y + 35]]);
  await stroke([[610, Y - 10], [660, Y - 10], [710, Y - 10]]);
  await stroke([[610, Y + 20], [660, Y + 20], [710, Y + 20]]);
  await stroke([[770, Y - 45], [795, Y - 20], [820, Y + 10], [850, Y + 45]]);
  await stroke([[850, Y - 45], [825, Y - 20], [800, Y + 10], [770, Y + 45]]);
  s.mark('dibujado');
  await p.waitForFunction(() => {
    const bar = document.querySelector('.reading');
    return bar && !bar.innerText.includes('leyendo');
  }, null, { timeout: 60000 });
  await p.waitForTimeout(2200);
  console.log('bar:', (await p.evaluate(() => document.querySelector('.reading').innerText)).replace(/\n/g, ' | '));
  await p.locator('.reading button', { hasText: 'verificar este paso' }).first().click();
  await s.settled(40000);
  await p.waitForTimeout(5000);
  console.log('cards-pen:', await cards());
  s.mark('beat-reject');

  // rejection: a true line that does not follow from the one above
  await p.selectOption('select', 'limite');
  await p.waitForTimeout(1500);
  await p.locator('button', { hasText: 'verificar todo' }).first().click();
  await s.settled(40000);
  await addTyped('(x-1)/(x-1) = 1');
  await p.waitForTimeout(6500);
  console.log('cards-reject:', await cards());
  s.mark('beat-tools');

  // tool choice: the panel shows which tool the agent picked and why
  await s.selectCard(3);
  await p.waitForTimeout(1200);
  await scrollPanel(7, 90);
  await scrollPanel(3, -90);
  await p.waitForTimeout(2000);
  console.log('panel-tools:', (await panelText()).slice(0, 700));
  s.mark('beat-edge');

  // honest edge: what the kernel actually proves on the limit exercise
  await s.selectCard(2);
  await p.waitForTimeout(1200);
  await scrollPanel(5, 80);
  await p.waitForTimeout(3000);
  console.log('panel-edge:', (await panelText()).slice(0, 700));
  s.mark('beat-close');
  await p.waitForTimeout(6000);
  s.mark('fin');
  console.log('cards-final:', await cards());
});
