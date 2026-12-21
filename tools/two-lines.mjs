import { chromium } from 'playwright';
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?dev=1&tl=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor && document.body.innerText.includes('kernel listo'), null, { timeout: 90000 });
await page.waitForTimeout(1200);
await page.keyboard.press('d');
async function stroke(pts) { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(100); }
// line 1 at y=680: "2x = 4"
await stroke([[620, 660], [660, 690]]);
await stroke([[700, 675], [740, 675]]);
await stroke([[770, 660], [790, 655], [800, 670], [790, 690], [765, 695], [800, 695]]);
// line 2 at y=800: "x = 2"
await stroke([[620, 790], [660, 810]]);
await stroke([[690, 795], [730, 795]]);
await stroke([[760, 780], [780, 775], [790, 790], [780, 810], [755, 815], [790, 815]]);
await page.waitForFunction(() => document.querySelector('.reading'), null, { timeout: 60000 });
console.log('first bar:', await page.evaluate(() => document.querySelector('.reading').innerText.replace(/\n/g, ' ')));
await page.locator('button', { hasText: 'verificar este paso' }).first().click();
await page.waitForTimeout(6000);
console.log('cards after first accept:', await page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((s) => s.type === 'step').map((s) => s.props.text).join(' ; ')));
console.log('ink left:', await page.evaluate(() => window.__pizarraEditor.getCurrentPageShapes().filter((s) => s.type === 'draw').length));
await page.screenshot({ path: '/tmp/two-lines.png' });
await b.close();
