// Draws the picture of playgrounds and courts with src/city/play/paint.ts and saves it as src/city/play/atlas.webp.
//   node tools/play-atlas.mjs [quality, 0 to 1]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
const data = await page.evaluate(async (quality) => {
  await document.fonts.load('800 32px "Bricolage Grotesque Variable"');
  const { paint } = await import('/src/city/play/paint.ts');
  return paint().toDataURL('image/webp', quality);
}, Number(process.argv[2] ?? 0.8));
const file = Buffer.from(data.split(',')[1], 'base64');
writeFileSync(new URL('../src/city/play/atlas.webp', import.meta.url), file);
console.log(`atlas.webp ${Math.round(file.length / 1024)} KB`);
await browser.close(); await server.close();
process.exit(0);
