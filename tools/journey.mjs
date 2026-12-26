// Makes a whole journey through the screen, as a person would: search, choose a vehicle, press Start, and drive until it arrives.
//   node tools/journey.mjs [--out shots] [--to "Marina Bay Sands"] [--from "Toa Payoh"] [--by car|bicycle] [--vehicle Taxi] [--size 1280x720] [--minutes 40] [--at 60,300]
// Pictures are kept of the search, the plan, the way at the given seconds, and the end. Needs Playwright with Chromium.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const out = opt('out', 'shots'), to = opt('to', 'Marina Bay Sands'), from = opt('from', ''), by = opt('by', 'car'), ride = opt('vehicle', by === 'car' ? 'Taxi' : 'City bicycle'), [width, height] = opt('size', '1280x720').split('x').map(Number), limit = +opt('minutes', 40) * 60, stops = opt('at', '6,60').split(',').map(Number);
mkdirSync(out, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width, height } }), errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
/** Steps the clock without drawing, then draws once. Real time passes too, so that files arrive. */
const pass = (seconds, step = 0.05, wait = 0) => page.evaluate(async ([seconds, step, wait]) => {
  const sg = window.sg, r = sg.renderer, draw = r.render, rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let slow = 0;
  r.render = (scene, camera) => { if (scene !== sg.scene) draw.call(r, scene, camera); };
  for (let t = 0, i = 0; t < seconds; t += step, i++) { const a = performance.now(); sg.tick(step); slow = Math.max(slow, performance.now() - a); if (wait || i % 10 === 0) await rest(wait); if (sg.travel.trip()?.arrived) break; }
  r.render = draw;
  sg.tick(0.01); sg.tick(0.01);
  const q = sg.travel.trip();
  return { slow, arrived: !!q?.arrived, s: q?.s, left: q?.left, off: q?.off, ...sg.travel.pose };
}, [seconds, step, wait]);
let bad = 0;
try {
  await page.goto(`http://127.0.0.1:${server.config.server.port || server.httpServer.address().port}/?still`);
  await page.waitForSelector('main.ready', { timeout: 120000 });
  await pass(3, 0.1, 40);
  await page.fill('.search input', to); await page.waitForSelector('[role=option]', { timeout: 60000 });
  await shot('1-search');
  await page.keyboard.press('Enter');
  await page.click('.card .go'); await page.waitForSelector('.planner');
  if (from) { await page.fill('[aria-label=Start]', from); await page.waitForSelector('[role=option]'); await page.keyboard.press('Enter'); }
  await page.click(`.crafts button:nth-child(${by === 'car' ? 1 : 2})`);
  await page.waitForSelector('.planner .primary:not(:disabled)', { timeout: 60000 });
  await page.click(`.garage button:has-text("${ride}")`);
  await pass(5, 0.1, 60); await shot('2-plan');
  console.log((await page.innerText('.crafts')).replace(/\s+/g, ' '), '|', await page.innerText('.about-way'));
  await page.click('.planner .primary');
  await page.waitForFunction(() => window.sg.travel.trip(), null, { timeout: 60000 });
  console.log(`Vehicle: ${await page.evaluate(() => window.sg.travel.chosen(window.sg.travel.mode.id)?.vehicle.id)}, route ${await page.evaluate(() => (window.sg.travel.trip().length / 1000).toFixed(2))} km`);
  let t = 0, last = null, still = 0;
  for (const at of [...stops, limit]) {
    while (t < at) {
      const d = Math.min(at - t, 15); last = await pass(d, 0.05, t < 8 ? 20 : 0); t += d;
      still = last.speed < 0.2 && !last.arrived ? still + d : 0;
      if (last.arrived || still > 150) break;
    }
    if (last.arrived || still > 150) break;
    await pass(1, 0.05, 60); await page.waitForTimeout(300); await shot(`3-way-${at}`);
    console.log(`${at} s: ${(last.s / 1000).toFixed(2)} km, ${(last.left / 1000).toFixed(2)} km to go, ${(last.speed * 3.6).toFixed(0)} km/h, slowest step ${last.slow.toFixed(0)} ms`);
  }
  await page.waitForTimeout(400); await pass(1, 0.05, 60); await shot('4-end');
  console.log(last.arrived ? `Arrived after ${(t / 60).toFixed(1)} min at ${last.x.toFixed(0)}, ${last.y.toFixed(0)}` : `DID NOT ARRIVE: ${JSON.stringify(last)}`);
  if (!last.arrived) bad = 1;
} catch (e) { console.log(String(e).slice(0, 600)); await shot('trouble').catch(() => {}); bad = 1; }
if (errors.length) { console.log(`ERRORS: ${[...new Set(errors)].join('\n').slice(0, 1500)}`); bad = 1; }
await browser.close(); await server.close();
process.exit(bad);
