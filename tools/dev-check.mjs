import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await p.goto('https://pizarra.franutn23.workers.dev/?dev=1&x=' + Date.now(), { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(9000);
console.log(await p.evaluate(() => JSON.stringify({ editor: !!window.__pizarraEditor, kernel: !!window.__kernel, text: document.body.innerText.slice(0, 60) })));
await b.close();
