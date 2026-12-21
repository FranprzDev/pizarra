import { session } from '../rec/lib.mjs';

await session('/tmp/segB2', async (s) => {
  await s.boot();
  await s.page.keyboard.press('d');
  const Y = 620;
  const stroke = async (pts) => {
    await s.page.mouse.move(pts[0][0], pts[0][1]);
    await s.page.mouse.down();
    for (const [x, y] of pts.slice(1)) await s.page.mouse.move(x, y, { steps: 14 });
    await s.page.mouse.up();
    await s.page.waitForTimeout(200);
  };
  // "x = 2"
  await stroke([[560, Y - 45], [585, Y - 20], [610, Y + 10], [640, Y + 45]]);
  await stroke([[640, Y - 45], [615, Y - 20], [590, Y + 10], [560, Y + 45]]);
  await stroke([[680, Y - 10], [730, Y - 10], [780, Y - 10]]);
  await stroke([[680, Y + 20], [730, Y + 20], [780, Y + 20]]);
  await stroke([[830, Y - 30], [860, Y - 45], [880, Y - 30], [878, Y - 5], [840, Y + 35], [885, Y + 35]]);
  s.mark('dibujado');
  await s.page.waitForFunction(() => {
    const bar = document.querySelector('.reading');
    return bar && !bar.innerText.includes('leyendo');
  }, null, { timeout: 60000 });
  await s.page.waitForTimeout(1400);
  await s.page.locator('.reading button', { hasText: 'verificar este paso' }).first().click();
  await s.settled(40000);
  s.mark('verificado');
  await s.page.waitForTimeout(2200);
  const cards = await s.page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + '] ' + (x.props.detail || '')));
  console.log('cards:', cards.join(' ; '));
  // select the rejected card so the panel shows its reason
  await s.selectCard(3);
  s.mark('seleccionado');
  await s.page.waitForTimeout(2000);
  console.log('panel:', (await s.page.locator('aside.panel').innerText()).replace(/\n+/g, ' | ').slice(0, 400));
  // the keyboard is the accessible fallback: rewrite the same card and check it again
  await s.page.locator('button[title="escribir con teclado"]').click();
  await s.page.waitForTimeout(400);
  const input = s.page.locator('input[aria-label="nuevo paso"]');
  await input.click();
  await s.page.keyboard.press('Control+A');
  await s.type('lim x->2 (x+2) = 4');
  s.mark('corregido');
  await s.page.waitForTimeout(600);
  await s.page.locator('button', { hasText: 'actualizar' }).first().click();
  await s.settled(40000);
  s.mark('reverificado');
  await s.page.waitForTimeout(2500);
  console.log('cards2:', await s.page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((x) => x.type === 'step').map((x) => x.props.text + ' [' + x.props.status + ']').join(' ; ')));
});
