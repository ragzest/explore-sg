// Rides through the built app and fails when something would make it hang. Runs in CI after `npm run build`.
//   node tools/ride.mjs [--seconds 20] [address hash...]
// It has no graphics card, so it does not judge frame rate. It counts what stalls every computer: shaders waited for in
// the middle of a frame, long scripts, needless shadow redraws, and more calls or triangles than docs/STANDARDS.md allows.
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), at = args.indexOf('--seconds'), seconds = at < 0 ? 20 : +args.splice(at, 2)[1];
const rides = args.length ? args : ['go=car,-150,-5900,2.2', 'go=bicycle,1700,2500,0.6'];
// One shader may be waited for: the trees paint their pictures for far away once, with a small shader of their own
const LIMITS = { waited: 1, script: 60, shadows: 7, calls: 700, triangles: 6 };

const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' }), port = server.httpServer.address().port;
const browser = await chromium.launch();
const ride = async (hash) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), errors = [];
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 }));
  // This browser cannot compile in the background. Pretend that it can and that every shader takes a while, as on a real driver
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, { getExtension, linkProgram, getProgramParameter } = gl, DONE = 0x91b1, since = new WeakMap();
    gl.getExtension = function (name) { return name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : getExtension.call(this, name); };
    gl.linkProgram = function (p) { since.set(p, performance.now()); linkProgram.call(this, p); };
    gl.getProgramParameter = function (p, k) { return k === DONE ? performance.now() - since.get(p) > 300 : getProgramParameter.call(this, p, k); };
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // Roads arrive late, as on a slow connection
  await page.route(/\/nav\/.*\.bin/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto(`http://127.0.0.1:${port}/?still#${hash}`);
  await page.waitForSelector('main.ready', { timeout: 120000 });
  await page.waitForFunction(() => window.sg.travel.active, null, { timeout: 60000 });
  const got = await page.evaluate(async (seconds) => {
    const sg = window.sg, r = sg.renderer, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), out = { frames: 0, script: 0, slowest: '', shadows: 0, calls: 0, triangles: 0, waited: 0 };
    // A software renderer is slow to draw, so most frames are only counted. Script time leaves the drawing out
    let drawing = 0, inside = {};
    const steps = [];
    const time = (o, k, name, sum) => { const f = o[k]; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { const d = performance.now() - t; if (sum) drawing += d; else inside[name] = (inside[name] ?? 0) + d; } }; };
    const shadow = r.shadowMap, redraw = shadow.render;
    shadow.render = function (...a) { if (shadow.needsUpdate) out.shadows++; return redraw.apply(this, a); };
    time(r, 'render', 'draw', true); time(sg.travel, 'update', 'travel'); time(sg, 'stream', 'stream'); time(sg.city, 'update', 'city');
    const add = sg.addTile; sg.addTile = function (...a) { const t = performance.now(), v = add.apply(this, a), d = performance.now() - t; steps.push([d, 'addTile']); return v; };
    const [route] = await sg.travel.routes(); if (route) sg.travel.follow(route);
    const from = performance.now(), end = from + seconds * 1000;
    sg.last = from;
    // Halfway, jump to the other end of the island
    let jumped = false, landed = null;
    const jump = () => { jumped = true; const t = sg.travel; t.follow(null); const x = t.pose.x > -4000 ? -17000 : 12419; void t.jumpTo(t.mode, { x, y: x < 0 ? -6500 : -345, heading: 0 }).then(() => { landed = Math.hypot(t.pose.x - x, t.pose.y - (x < 0 ? -6500 : -345)); }); };
    // A slow machine draws few frames, so give the jump time to land. The ceiling makes a real hang fail
    while (performance.now() < end || (landed === null && performance.now() < end + 60000)) {
      drawing = 0; inside = {};
      if (!jumped && performance.now() > (from + end) / 2) jump();
      const t = performance.now(); sg.tick(); const script = performance.now() - t - drawing;
      if (out.frames++ > 3) steps.push([script, Object.entries(inside).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '']);
      out.calls = Math.max(out.calls, r.info.render.calls); out.triangles = Math.max(out.triangles, r.info.render.triangles / 1e6);
      await wait(1);
    }
    // The third longest, because a busy machine can hold up any single step
    [out.script, out.slowest] = steps.sort((a, b) => b[0] - a[0])[2] ?? [0, ''];
    out.landed = landed; out.waited = sg.gate.stalled; out.shadows /= (performance.now() - from) / 1000; out.failed = sg.city.cost().filter((p) => p.failed).map((p) => p.id);
    return out;
  }, seconds);
  await page.close();
  const over = Object.entries(LIMITS).filter(([k, max]) => got[k] > max).map(([k, max]) => `${k} ${got[k].toFixed(1)} is over ${max}`);
  if (got.landed === null || got.landed > 700) over.push(`a jump across the island ended ${got.landed === null ? 'nowhere' : `${Math.round(got.landed)} m off`}`);
  if (got.frames < 10) over.push(`only ${got.frames} frames`);
  over.push(...got.failed.map((id) => `part ${id} failed`), ...errors.map((e) => e.slice(0, 200)));
  console.log(`${hash}: ${got.frames} frames, script ${got.script.toFixed(0)} ms in the third longest step (${got.slowest}), ${got.waited} shaders waited for, ${got.shadows.toFixed(1)} shadow redraws a second, ${got.calls} calls, ${got.triangles.toFixed(2)} M triangles${over.length ? `\n  TOO MUCH: ${over.join('; ')}` : ''}`);
  return over.length;
};
let bad = 0;
for (const hash of rides) bad += await ride(hash);
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
