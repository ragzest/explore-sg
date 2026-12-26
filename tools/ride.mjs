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
const LIMITS = { waited: 1, script: 60, shadows: 7, calls: 900, triangles: 9 }; // calls and triangles with the shadows, which docs/STANDARDS.md leaves out

// Share of people and vehicles on the move around a rider who stands still. The rest wait at lights, chat or queue
const ALIVE = { people: 0.5, traffic: 0.3 };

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
  // A file that is asked for under a wrong address comes back as the page itself
  page.on('response', (r) => { if (/\.(bin|json|webp|png|mp3|ogg)(\?|$)/.test(r.url()) && (!r.ok() || /html/.test(r.headers()['content-type'] ?? ''))) errors.push(`no such file: ${new URL(r.url()).pathname}`); });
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
    // Stand still at a busy corner, then open the menu. The city has to go on by itself. Nothing is drawn, so this runs faster than life
    const t = sg.travel, moved = (kinds) => {
      // By where they are, because whatever is frozen still has a speed. Whoever went anywhere in all that time counts, so pauses do not
      const all = new Map();
      return {
        see() { for (const m of sg.city.movers) if (m.id !== 'me' && !m.parked && kinds.includes(m.kind)) { const o = all.get(m.id); if (!o) all.set(m.id, { x: m.x, y: m.y, n: 1, far: 0 }); else { o.n++; o.far = Math.max(o.far, Math.hypot(m.x - o.x, m.y - o.y)); } } },
        get share() { const long = [...all.values()].filter((o) => o.n >= 10); return long.length ? long.filter((o) => o.far > 1).length / long.length : 0; },
      };
    };
    r.render = () => {};
    await t.jumpTo(t.mode, { x: 2536, y: -6543, heading: 0 });
    const live = async (name, seconds) => {
      const people = moved(['person']), traffic = moved(['car', 'bus', 'cycle']);
      for (let k = 0; k < seconds * 20; k++) { sg.tick(0.05); if (k % 10 === 0) await wait(2); if (k > seconds * 10 && k % 20 === 0) { people.see(); traffic.see(); } }
      out.live[name] = { people: people.share, traffic: traffic.share };
    };
    out.live = {};
    for (let k = 0; k < 40; k++) { sg.tick(0.05); await wait(50); } // people and roads arrive
    await live('standing', 90); t.setMenu(true); await live('menu', 90); t.setMenu(false);
    // The third longest, because a busy machine can hold up any single step
    [out.script, out.slowest] = steps.sort((a, b) => b[0] - a[0])[2] ?? [0, ''];
    out.landed = landed; out.waited = sg.gate.stalled; out.shadows /= (performance.now() - from) / 1000; out.failed = sg.city.cost().filter((p) => p.failed).map((p) => p.id);
    // The live site does not look at the driver's messages, so a shader with a mistake only leaves its things out of the picture
    const gl = r.getContext();
    out.broken = r.info.programs.filter((p) => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map((p) => `${p.name} ${p.cacheKey.split(',').pop()}: ${gl.getShaderInfoLog(p.fragmentShader) || gl.getShaderInfoLog(p.vertexShader) || gl.getProgramInfoLog(p.program)}`.trim().slice(0, 200));
    return out;
  }, seconds);
  await page.close();
  const over = Object.entries(LIMITS).filter(([k, max]) => got[k] > max).map(([k, max]) => `${k} ${got[k].toFixed(1)} is over ${max}`);
  if (got.landed === null || got.landed > 700) over.push(`a jump across the island ended ${got.landed === null ? 'nowhere' : `${Math.round(got.landed)} m off`}`);
  for (const [k, v] of Object.entries(got.live)) for (const who of ['people', 'traffic']) if (v[who] < ALIVE[who]) over.push(`with the rider ${k === 'menu' ? 'in the menu' : 'standing'}, only ${Math.round(v[who] * 100)}% of ${who} move`);
  if (got.frames < 10) over.push(`only ${got.frames} frames`);
  over.push(...got.failed.map((id) => `part ${id} failed`), ...got.broken.map((b) => `broken shader ${b}`), ...errors.map((e) => e.slice(0, 200)));
  console.log(`${hash}: ${got.frames} frames, script ${got.script.toFixed(0)} ms in the third longest step (${got.slowest}), ${got.waited} shaders waited for, ${got.shadows.toFixed(1)} shadow redraws a second, ${got.calls} calls, ${got.triangles.toFixed(2)} M triangles; around a rider who stands ${Math.round(got.live.standing.people * 100)}% of people and ${Math.round(got.live.standing.traffic * 100)}% of traffic move, in the menu ${Math.round(got.live.menu.people * 100)}% and ${Math.round(got.live.menu.traffic * 100)}%${over.length ? `\n  TOO MUCH: ${over.join('; ')}` : ''}`);
  return over.length;
};
/** The title screen stops the drawing behind it a moment after loading. It once did so to people who had gone in already. */
const drawing = async (page) => {
  await page.waitForTimeout(2500);
  const from = await page.evaluate(() => window.drawn);
  return page.waitForFunction((n) => window.drawn > n, from, { timeout: 20000 }).then(() => true, () => false);
};
/** Somebody opens the map before the city has loaded, and looks for a block of flats. */
const search = async () => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // The rides below never see the map, so its shaders are checked here. The live version does not report a broken one by itself
  await page.addInitScript(() => { const gl = WebGL2RenderingContext.prototype, link = gl.linkProgram; window.programs = []; gl.linkProgram = function (p) { link.call(this, p); window.programs.push([this, p]); }; });
  await page.addInitScript(() => { for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[k] = () => { window.drawn = (window.drawn ?? 0) + 1; }; });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.click('.landing .over');
  await page.waitForSelector('.landing', { state: 'detached', timeout: 120000 });
  const alive = await drawing(page);
  await page.fill('input', '415B Fernvale'); await page.waitForSelector('[role=option]', { timeout: 60000 }); await page.keyboard.press('Enter');
  // The address follows the view: x, y and distance, and then the building
  const there = await page.waitForFunction(() => { const v = location.hash.slice(1).split(',').map(Number); return v.length === 7 && v[2] < 2000; }, null, { timeout: 60000 }).then(() => true, () => false);
  // A model made by hand stands here, so the list knows a building that the map does not have
  await page.fill('input', 'Changi Airport Terminal 1'); await page.waitForSelector('[role=option]:has-text("Changi Airport Terminal 1")', { timeout: 60000 }); await page.keyboard.press('Enter');
  const model = await page.waitForFunction(() => { const v = location.hash.slice(1).split(',').map(Number); return v[0] > 15000 && v[2] < 2000 && document.querySelector('.card'); }, null, { timeout: 60000 }).then(() => true, () => false);
  errors.push(...await page.evaluate(() => window.programs.filter(([gl, p]) => gl.isProgram(p) && !gl.getProgramParameter(p, gl.LINK_STATUS))
    .map(([gl, p]) => `shader: ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' ').trim().slice(0, 120) || gl.getProgramInfoLog(p)}`)));
  console.log(`Search on a first visit: ${there ? 'flew there' : 'NEVER GOT THERE'}, ${model ? 'and to a place with its own model' : 'BUT NOT TO A PLACE WITH ITS OWN MODEL'}${alive ? '' : ', FROZEN'}${errors.length ? `  ERRORS: ${errors.join('; ').slice(0, 400)}` : ''}`);
  await page.close();
  return there && model && alive && !errors.length ? 0 : 1;
};
/** The graphics card drops the page, as it may on a small computer: the page has to come back in the same place by itself. */
const lost = async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  await page.addInitScript(() => {
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[k] = () => { window.drawn = (window.drawn ?? 0) + 1; };
    window.fresh = true;
  });
  await page.goto(`http://127.0.0.1:${port}/#go=bicycle,1700,2500,0.6`);
  const riding = () => page.waitForFunction(() => window.fresh && document.querySelector('main.trip'), null, { timeout: 120000 });
  await riding();
  await page.evaluate(() => { window.fresh = false; document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(); });
  const back = await riding().then(() => drawing(page), () => false), there = page.url().includes('#go=bicycle,1');
  console.log(`After losing the graphics card: ${back && there ? 'riding again' : 'NEVER CAME BACK'}`);
  await page.close();
  return back && there ? 0 : 1;
};
/**
 * Somebody opens the site for the first time and clicks at once. With `update`, a new version replaces the one they opened
 * and its files are gone, `before` they click or `during` the loading: the page has to load the new one by itself.
 */
const visit = async (update) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 180 } }), page = await context.newPage(), url = `http://127.0.0.1:${port}/`, errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // Only whether the ride starts counts here, and drawing without a graphics card takes minutes on a slow machine
  await page.addInitScript(() => { for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[k] = () => { window.drawn = (window.drawn ?? 0) + 1; }; });
  // The worst moment to click is when the page is already on its way out
  if (update === 'during') await page.addInitScript(() => { if (!sessionStorage.getItem('left')) addEventListener('beforeunload', () => { sessionStorage.setItem('left', '1'); document.querySelector('.landing .start').click(); }); });
  let gone = update === 'during', loads = 0;
  await page.route(url, async (r) => {
    const live = await r.fetch(), first = update && r.request().isNavigationRequest() && !loads++;
    await r.fulfill({ response: live, body: first ? (await live.text()).replace(/(name="files" content=")/, '$1old-') : await live.text() });
    if (!first) gone = false;
  });
  // An update takes the scripts first when the map files did not change
  await page.route(update === 'during' ? /\/assets\/(?!index-)/ : /\/(data|city)-|\/assets\/(?!index-)/, (r) => (gone ? r.fulfill({ status: 404, body: 'gone' }) : r.continue()));
  await page.goto(url);
  if (update === 'before') { await page.waitForSelector('main.ready', { timeout: 120000, state: 'attached' }); gone = true; }
  if (update !== 'during') await page.click('.landing .start');
  const from = Date.now();
  // Riding, with the title screen out of the way
  const riding = await page.waitForFunction(() => location.hash.startsWith('#go=bicycle') && document.querySelector('main.trip') && !document.querySelector('.landing'), null, { timeout: 120000 }).then(() => true, () => false);
  const alive = riding && await drawing(page);
  const name = update === 'before' ? 'Start after an update' : update ? 'Start during an update' : 'Start on a first visit', ok = riding && alive && !errors.length && (!update || loads > 1);
  console.log(`${name}: ${riding ? `riding after ${((Date.now() - from) / 1000).toFixed(0)} s` : 'NEVER STARTED'}${riding && !alive ? ', then FROZEN' : ''}${update ? `, page loaded ${loads} times` : ''}${errors.length ? `  ERRORS: ${errors.join('; ').slice(0, 400)}` : ''}`);
  await page.unrouteAll({ behavior: 'ignoreErrors' }); await context.close();
  return ok ? 0 : 1;
};
let bad = (await visit('')) + (await visit('before')) + (await visit('during')) + (await search()) + (await lost());
for (const hash of rides) bad += await ride(hash);
await browser.close(); await server.close();
process.exit(bad ? 1 : 0);
