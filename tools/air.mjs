// Pictures and running costs from the air, for reviews.
//   node tools/air.mjs [--out shots] [--time day|dusk|night] [--size 1280x720] [name=x,y,height,heading[,view[,vehicle]]...]
// Needs Playwright with Chromium, which is not a dependency of the app.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const VIEWS = { bay: '4300,-7300,210,-2.2', orchard: '500,-5300,190,-2.4', toapayoh: '2500,-3700,190,-0.2', coast: '7300,-7250,140,1.35', island: '1500,-9800,1200,-0.1' };
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const out = opt('out', 'shots'), time = opt('time', 'day'), [width, height] = opt('size', '1280x720').split('x').map(Number), ui = opt('ui', ''), touch = opt('touch', ''), pose = opt('js', '');
const views = args.length ? args.map((a) => { const [n, v] = a.split('='); return [n, v ?? VIEWS[n]]; }) : Object.entries(VIEWS);
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width, height }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }));
page.on('console', (m) => { if (m.type() === 'error') console.log('  error:', m.text().slice(0, 600)); });
page.on('pageerror', (e) => console.log('  error:', String(e)));
const first = views[0][1].split(',');
await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?still#go=helicopter,${first[0]},${first[1]},${first[3]}`);
await page.waitForFunction(() => window.sg?.travel?.active, null, { timeout: 120000 });
for (const [name, v] of views) {
  const [x, y, z, h, view = 'third', id] = v.split(','), t0 = Date.now();
  const cost = await page.evaluate(async ({ x, y, z, h, view, id, time, pose }) => {
    const sg = window.sg, t = sg.travel, r = sg.renderer, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), draw = r.render;
    if (id) t.choose(id);
    sg.setTime(time);
    t.jump({ x, y, heading: h }, 5); t.blend = null; t.setView(view); t.blend = null;
    const c = t.flight.c, hold = () => { c.x = x; c.y = y; c.z = c.hold = t.flight.floor(x, y) + z; c.heading = h; };
    hold(); r.render = (s, cam) => { if (s !== sg.scene) draw.call(r, s, cam); };
    let calm = 0;
    for (let i = 0; i < 260 && calm < 4; i++) { sg.tick(0.1); hold(); await wait(35); calm = i > 30 && !sg.loading.size && !sg.city?.pending ? calm + (i % 4 === 0) : 0; }
    r.render = draw; if (pose) await new Function('sg', 't', 'c', `return (async () => { ${pose} })()`)(sg, t, c);
    sg.tick(0.01); sg.tick(0.01);
    r.info.autoReset = false; r.info.reset(); r.shadowMap.needsUpdate = false;
    const drawn = {}, tri = {}, owner = (o) => { for (let p = o; p; p = p.parent) if (p.userData.part ?? p.name) return p.userData.part ?? p.name; let p = o; while (p.parent && p.parent !== sg.scene) p = p.parent; return p === t.rig ? 'craft' : `${p.type} ${o.material?.customProgramCacheKey?.().slice(0, 24) ?? ''}`; };
    const plain = r.renderBufferDirect;
    r.renderBufferDirect = function (cam, s, g, m, o, q) { const k = owner(o), a = r.info.render.triangles; drawn[k] = (drawn[k] ?? 0) + 1; plain.call(this, cam, s, g, m, o, q); tri[k] = (tri[k] ?? 0) + r.info.render.triangles - a; };
    r.render(sg.scene, sg.camera); r.renderBufferDirect = plain;
    const a = { calls: r.info.render.calls, triangles: r.info.render.triangles, programs: r.info.programs.length, tiles: sg.tiles.size }; r.info.autoReset = true;
    return { ...a, top: Object.entries(drawn).sort((p, q) => q[1] - p[1]).slice(0, 14).map(([k, n]) => `${k} ${n}/${((tri[k] ?? 0) / 1e3).toFixed(0)}k`).join(', ') };
  }, { x: +x, y: +y, z: +z, h: +h, view, id, time, pose });
  if (ui) await page.screenshot({ path: `${out}/${name}.png` });
  else { const b = await page.evaluate(() => { window.sg.renderer.render(window.sg.scene, window.sg.camera); return document.querySelector('canvas').toDataURL('image/jpeg', 0.92); }); (await import('node:fs')).writeFileSync(`${out}/${name}.jpg`, Buffer.from(b.split(',')[1], 'base64')); }
  console.log(`${name.padEnd(12)} ${cost.calls} calls ${(cost.triangles / 1e6).toFixed(2)} M triangles ${cost.programs} programs ${cost.tiles} tiles (${((Date.now() - t0) / 1000).toFixed(0)} s)\n    ${cost.top}`);
}
await browser.close(); await server.close(); process.exit(0);
