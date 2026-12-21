import { session } from '../rec/lib.mjs';

await session('/tmp/probe2', async (s) => {
  await s.boot();
  await s.page.selectOption('select', 'despeje');
  await s.page.waitForTimeout(1500);
  await s.page.keyboard.press('d');
  const Y = 620;
  const stroke = async (pts) => {
    await s.page.mouse.move(pts[0][0], pts[0][1]);
    await s.page.mouse.down();
    for (const [x, y] of pts.slice(1)) await s.page.mouse.move(x, y, { steps: 14 });
    await s.page.mouse.up();
    await s.page.waitForTimeout(200);
  };
  // "2 = x"
  await stroke([[560, Y - 30], [590, Y - 40], [575, Y - 5], [610, Y + 40], [545, Y + 40]]);
  await stroke([[660, Y - 10], [710, Y - 10], [760, Y - 10]]);
  await stroke([[660, Y + 20], [710, Y + 20], [760, Y + 20]]);
  await stroke([[810, Y - 45], [835, Y - 20], [860, Y + 10], [890, Y + 45]]);
  await stroke([[890, Y - 45], [865, Y - 20], [840, Y + 10], [810, Y + 45]]);
  s.mark('dibujado');
  await s.page.waitForFunction(() => {
    const bar = document.querySelector('.reading');
    return bar && !bar.innerText.includes('leyendo');
  }, null, { timeout: 60000 });
  await s.page.waitForTimeout(1400);
  console.log('bar:', (await s.page.evaluate(() => document.querySelector('.reading').innerText)).replace(/\n/g, ' | '));
  await s.page.locator('.reading button', { hasText: 'verificar este paso' }).first().click();
  await s.settled(40000);
  await s.page.waitForTimeout(2200);
  console.log('cards:', await s.page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + '] ' + (x.props.detail || '')).join(' ; ')));
});
