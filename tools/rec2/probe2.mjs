import { session } from '../rec/lib.mjs';

await session('/tmp/probe3', async (s) => {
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
  // "2 = x" with the strokes that read correctly before
  await stroke([[500, Y - 30], [530, Y - 45], [550, Y - 30], [548, Y - 5], [510, Y + 35], [555, Y + 35]]);
  await stroke([[610, Y - 10], [660, Y - 10], [710, Y - 10]]);
  await stroke([[610, Y + 20], [660, Y + 20], [710, Y + 20]]);
  await stroke([[770, Y - 45], [795, Y - 20], [820, Y + 10], [850, Y + 45]]);
  await stroke([[850, Y - 45], [825, Y - 20], [800, Y + 10], [770, Y + 45]]);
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
  console.log('panel:', (await s.page.locator('aside.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 500));
});
