// Pictures and running costs from fixed places, for reviews and before/after images.
//   node tools/look.mjs [--out shots] [--time day|dusk|night] [--size 1280x720] [view...]
// A view is a name from VIEWS or any address hash, such as 'go=car,2290,-8135,3.1' or '1662,-989,700,1.1,0.4'.
// Needs Playwright with Chromium, which is not a dependency of the app.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
export const VIEWS = {
  island: '', bay: '2700,-8300,2600,1.05,-0.6', amk: '1700,2500,900,1.1,0.5', tampines: '12600,-600,900,1.1,0.4', jurong: '-17000,-6500,2500,1.1,0.3',
  'street-cbd': 'go=car,2290,-8135,3.1', 'street-hdb': 'go=bicycle,1700,2500,0.6', 'street-orchard': 'go=car,-150,-5900,2.2', 'street-bishan': 'go=bicycle,1662,-960,0.4',
};
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const out = opt('out', 'shots'), time = opt('time', 'day'), [width, height] = opt('size', '1280x720').split('x').map(Number), views = args.length ? args : Object.keys(VIEWS);
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(), rows = [];
for (const v of views) {
  const page = await browser.newPage({ viewport: { width, height } }), trouble = [];
  // Measure what a desktop draws, not the reduced detail for small machines
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }));
  let bytes = 0;
  page.on('console', (m) => { if (m.type() === 'error') trouble.push(m.text()); });
  page.on('pageerror', (e) => trouble.push(String(e)));
  page.on('response', (r) => { if (/\/(data|city|bus)\//.test(r.url())) bytes += Number(r.headers()['content-length'] ?? 0); });
  const hash = VIEWS[v] ?? v;
  await page.goto(`http://127.0.0.1:${server.config.server.port || server.httpServer.address().port}/?still${hash ? `#${hash}` : ''}`);
  await page.waitForSelector('main.ready', { timeout: 120000 });
  if (hash.startsWith('go=')) await page.waitForFunction(() => window.sg.travel.active, null, { timeout: 60000 });
  // Step the clock until everything in view has arrived, without waiting for real frames
  const cost = await page.evaluate(async (time) => {
    const sg = window.sg, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), r = sg.renderer, draw = r.render;
    // Through the buttons, so the panels and the miniature blur change too
    const press = (label) => [...document.querySelectorAll('.dock [role=radio]')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)?.click();
    press({ day: 'Day', dusk: 'Dusk', night: 'Night' }[time]); if (!location.hash.startsWith('#go=') && location.hash) press('Realistic');
    r.render = (scene, camera) => { if (scene !== sg.scene) draw.call(r, scene, camera); }; // reflections are still made
    let calm = 0;
    for (let i = 0; i < 400 && calm < 4; i++) { sg.tick(0.1); await wait(60); calm = i > 60 && !sg.loading.size && !(sg.city?.pending) ? calm + (i % 4 === 0) : 0; }
    r.render = draw;
    sg.tick(0.01); sg.tick(0.01); // some parts paint their textures in the first frame that is drawn
    r.info.autoReset = false; r.info.reset(); r.shadowMap.needsUpdate = false;
    // Whose draw calls they are: the nearest named group above each thing that is drawn
    const drawn = {}, owner = (o) => { for (let p = o; p; p = p.parent) if (p.userData.part ?? p.name) return p.userData.part ?? p.name; let p = o; while (p.parent && p.parent !== sg.scene) p = p.parent; return `${p.type} ${o.material?.customProgramCacheKey?.().slice(0, 24) ?? ''}`; };
    const plain = r.renderBufferDirect;
    r.renderBufferDirect = function (cam, scene, geo, mat, o, group) { const k = owner(o); drawn[k] = (drawn[k] ?? 0) + 1; return plain.call(this, cam, scene, geo, mat, o, group); };
    r.render(sg.scene, sg.camera);
    r.renderBufferDirect = plain;
    const main = { calls: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs.length };
    r.info.autoReset = true;
    return { ...main, drawn, tiles: sg.tiles.size, parts: sg.city?.cost() ?? [], settled: calm >= 4 };
  }, time);
  const name = v.replace(/[^\w.-]+/g, '_');
  await page.screenshot({ path: `${out}/${name}.png` });
  rows.push({ view: v, ...cost, mb: +(bytes / 1e6).toFixed(2), trouble });
  console.log(`${v.padEnd(16)} ${String(cost.calls).padStart(5)} calls ${(cost.triangles / 1e6).toFixed(2).padStart(6)} M triangles ${String(cost.programs).padStart(4)} programs ${(bytes / 1e6).toFixed(1).padStart(5)} MB${cost.settled ? '' : '  (still loading)'}${trouble.length ? `  ERRORS: ${trouble.join(' | ').slice(0, 400)}` : ''}`);
  console.log(`    drawn: ${Object.entries(cost.drawn).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  for (const p of cost.parts) if (p.blocks || p.triangles || p.failed) console.log(`    ${p.id.padEnd(14)} ${p.blocks} blocks ${p.meshes} meshes ${(p.triangles / 1e3).toFixed(0)} k triangles${p.failed ? '  FAILED' : ''}`);
  await page.close();
}
writeFileSync(`${out}/cost.json`, JSON.stringify(rows, null, 1));
await browser.close(); await server.close();
process.exit(rows.some((r) => r.trouble.length || r.parts.some((p) => p.failed)) ? 1 : 0);
