// Finds surfaces that flicker: moves the camera by a few millimetres and paints every pixel that changes pink.
//   node tools/flicker.mjs --out DIR view...      a view is an address hash, such as '6750,-4660,420,1.15,0.4'
// Thin bright lines always change a little. Look for whole pink patches. Needs Playwright, like look.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), k = args.indexOf('--out'), out = k < 0 ? 'shots' : args.splice(k, 2)[1], views = args;
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch();
for (const v of views) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/?still#${v}`); await p.waitForSelector('main.ready', { timeout: 120000 });
  const r = await p.evaluate(async () => {
    const sg = window.sg, R = sg.renderer, draw = R.render, wait = (ms) => new Promise((k) => setTimeout(k, ms));
    [...document.querySelectorAll('.dock [role=radio]')].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === 'Realistic')?.click();
    R.render = (s, c) => { if (s !== sg.scene) draw.call(R, s, c); }; let calm = 0;
    for (let i = 0; i < 300 && calm < 4; i++) { sg.tick(0.1); await wait(50); calm = i > 60 && !sg.loading.size && !sg.city?.pending ? calm + 1 : 0; }
    R.render = draw; sg.tick(0.01); sg.tick(0.01);
    const shot = () => { R.setRenderTarget(null); R.render(sg.scene, sg.camera); const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(R.domElement, 0, 0, 1280, 720); return [g.getImageData(0, 0, 1280, 720).data, c]; };
    const cam = sg.camera, [a, ca] = shot(), hits = new Uint8Array(1280 * 720), px = cam.position.clone();
    for (const s of [.004, -.007, .011]) { cam.position.set(px.x + s, px.y + s * .7, px.z - s); cam.updateMatrixWorld(true); const [d] = shot(); for (let i = 0; i < hits.length; i++) { const e = Math.abs(a[i * 4] - d[i * 4]) + Math.abs(a[i * 4 + 1] - d[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - d[i * 4 + 2]); if (e > 60) hits[i] = 1; } }
    let n = 0; const g = ca.getContext('2d'), im = g.getImageData(0, 0, 1280, 720); for (let i = 0; i < hits.length; i++) if (hits[i]) { n++; im.data.set([255, 0, 200], i * 4); } g.putImageData(im, 0, 0);
    return [n, ca.toDataURL('image/png')];
  });
  console.log(v, r[0], 'pixels'); writeFileSync(`${out}/${v}.png`, Buffer.from(r[1].split(',')[1], 'base64')); await p.close();
}
await b.close(); await server.close(); process.exit(0);
