import { session } from '../rec/lib.mjs';

await session('/tmp/segA2', async (s) => {
  await s.boot();
  await s.page.keyboard.press('d');
  const Y = 620;
  // "x = 2" drawn slowly and large
  await s.page.mouse.move(560, Y - 45);
  await s.page.mouse.down();
  for (const [x, y] of [[585, Y - 20], [610, Y + 10], [640, Y + 45]]) await s.page.mouse.move(x, y, { steps: 14 });
  await s.page.mouse.up();
  await s.page.waitForTimeout(200);
  await s.page.mouse.move(640, Y - 45);
  await s.page.mouse.down();
  for (const [x, y] of [[615, Y - 20], [590, Y + 10], [560, Y + 45]]) await s.page.mouse.move(x, y, { steps: 14 });
  await s.page.mouse.up();
  await s.page.waitForTimeout(200);
  await s.page.mouse.move(680, Y - 10);
  await s.page.mouse.down();
  for (const x of [730, 780]) await s.page.mouse.move(x, Y - 10, { steps: 10 });
  await s.page.mouse.up();
  await s.page.waitForTimeout(200);
  await s.page.mouse.move(680, Y + 20);
  await s.page.mouse.down();
  for (const x of [730, 780]) await s.page.mouse.move(x, Y + 20, { steps: 10 });
  await s.page.mouse.up();
  await s.page.waitForTimeout(200);
  await s.page.mouse.move(830, Y - 30);
  await s.page.mouse.down();
  for (const [x, y] of [[860, Y - 45], [880, Y - 30], [878, Y - 5], [840, Y + 35], [885, Y + 35]]) await s.page.mouse.move(x, y, { steps: 12 });
  await s.page.mouse.up();
  s.mark('dibujado');
  await s.page.waitForFunction(() => {
    const bar = document.querySelector('.reading');
    return bar && !bar.innerText.includes('leyendo');
  }, null, { timeout: 60000 });
  await s.page.waitForTimeout(1200);
  console.log('bar:', await s.page.evaluate(() => document.querySelector('.reading').innerText.replace(/\n/g, ' ')));
  s.mark('leido');
  const btn = s.page.locator('.reading button', { hasText: 'verificar este paso' }).first();
  if (await btn.count()) {
    await btn.click();
    await s.settled(40000);
  }
  s.mark('aceptado');
  await s.page.waitForTimeout(2500);
  console.log('cards:', await s.page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + ']').join(' ; ')));
});
