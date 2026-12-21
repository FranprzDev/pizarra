import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
await page.goto('https://pizarra.franutn23.workers.dev/?dev=1&rd=' + Date.now(), { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pizarraEditor, null, { timeout: 60000 });
await page.waitForTimeout(1500);
await page.keyboard.press('d');
async function stroke(pts) { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(150); }
await stroke([[620, 660], [660, 690]]);
await stroke([[700, 675], [740, 675]]);
await stroke([[770, 660], [790, 655], [800, 670], [790, 690], [765, 695], [800, 695]]);
await page.waitForTimeout(600);
const dataUrl = await page.evaluate(() => {
  const ed = window.__pizarraEditor;
  const shapes = ed.getCurrentPageShapes().filter((s) => s.type === 'draw');
  const points = [];
  for (const shape of shapes) for (const seg of shape.props.segments || []) for (const p of seg.points || []) points.push({ x: shape.x + p.x, y: shape.y + p.y });
  const minX = Math.min(...points.map((p) => p.x)), maxX = Math.max(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y)), maxY = Math.max(...points.map((p) => p.y));
  const pad = 24, width = Math.max(60, maxX - minX), height = Math.max(60, maxY - minY);
  const scale = Math.min(3, 1200 / width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((width + pad * 2) * scale);
  canvas.height = Math.ceil((height + pad * 2) * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#111827'; ctx.lineWidth = Math.max(3, 5 * scale); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const shape of shapes) for (const seg of shape.props.segments || []) {
    const pts = seg.points || []; if (!pts.length) continue;
    ctx.beginPath();
    ctx.moveTo((shape.x + pts[0].x - minX + pad) * scale, (shape.y + pts[0].y - minY + pad) * scale);
    for (const p of pts.slice(1)) ctx.lineTo((shape.x + p.x - minX + pad) * scale, (shape.y + p.y - minY + pad) * scale);
    ctx.stroke();
  }
  return JSON.stringify({ url: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height, scale, shapes: shapes.length });
});
const { url, w, h, scale, shapes } = JSON.parse(dataUrl);
writeFileSync('/tmp/raster.png', Buffer.from(url.split(',')[1], 'base64'));
console.log({ w, h, scale, shapes });
await b.close();
