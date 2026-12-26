// Goes through Explore, Map and Game in one page and checks that each leaves the others as they were.
//   node tools/modes.mjs [--out shots]
// Needs Playwright with Chromium, which is not a dependency of the app.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), out = args[args.indexOf('--out') + 1] && args.includes('--out') ? args[args.indexOf('--out') + 1] : '';
if (out) mkdirSync(out, { recursive: true });
const { places } = JSON.parse(readFileSync(new URL('../src/game/data/places.json', import.meta.url), 'utf8'));
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), trouble = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) trouble.push(what); };
page.on('pageerror', (e) => trouble.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') trouble.push(m.text()); });
const shot = (name) => out && page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 85 });
/** Steps the clock without drawing, which is slow without a graphics card, and draws once at the end. */
const step = (n) => page.evaluate(async (n) => {
  const { sg } = window, r = sg.renderer, draw = r.render;
  r.render = (s, c) => { if (s !== sg.scene) draw.call(r, s, c); };
  for (let i = 0; i < n; i++) { sg.tick(0.1); await new Promise((ok) => setTimeout(ok, 15)); }
  r.render = draw; sg.tick(0.01); sg.tick(0.01);
}, n);
const state = () => page.evaluate(() => { const { sg } = window, t = sg.travel; return { ride: t.mode?.id ?? '', x: t.pose.x, y: t.pose.y, view: t.view, auto: t.auto, car: `${t.chosen('car').vehicle.id} ${t.chosen('car').colour}`, guest: !!sg.guest, look: sg.view, game: !!document.querySelector('.game'), hash: location.hash }; });
const save = () => page.evaluate(() => JSON.parse(localStorage.getItem('explore-sg:game') ?? 'null'));
const to = async (way) => { await page.click(`.switcher [data-way=${way}]`); await page.waitForTimeout(400); };

await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?still`);
await page.waitForSelector('main.ready', { state: 'attached', timeout: 120000 });
await step(5);
const map = await state();
check(!map.game && await save() === null, 'the map starts without a trace of the game');

await page.click('.ways button:nth-child(3)');
await page.waitForFunction(() => window.sg.travel.active, null, { timeout: 60000 });
await page.evaluate(() => { const t = window.sg.travel; t.choose('sedan'); t.setView('high'); });
await step(5);
const ride = await state();
check(ride.ride === 'car' && !ride.game && await save() === null, 'Explore runs without the game');

await page.keyboard.press('Escape'); await page.waitForSelector('.pause'); await to('game');
await page.waitForSelector('.welcome', { timeout: 60000 }); await shot('game-welcome');
await page.fill('.welcome input', 'Test'); await page.click('.welcome .g-go');
await step(20); await shot('game-hub');
await page.click('.hub header nav button:text-is("Garage")'); await step(8); await shot('game-garage');
check(await page.evaluate(() => !!window.sg.guest.stage), 'the garage takes the place of the city');
await page.click('.hub header nav button:text-is("Play")'); await step(2);
check(await page.evaluate(() => !window.sg.guest.stage), 'and gives it back');
await page.click('.play .acts .g-go');
await page.waitForSelector('.hud', { timeout: 60000 }); await step(15); await shot('game-mission');
check((await state()).ride === 'bicycle', 'the first mission starts by bicycle');
for (const id of ['merlion', 'esplanade', 'helix']) {
  const p = places.find((q) => q.id === id);
  await page.evaluate(([x, y]) => { const t = window.sg.travel; t.jump({ x, y, heading: 0 }); }, [p.x, p.y]);
  await step(5);
}
await page.waitForSelector('.outcome'); await shot('game-result');
check((await save()).missions.first?.n === 1 && Object.keys((await save()).found).length >= 3, 'the mission ends, and is saved');
await page.keyboard.press('Escape'); await page.waitForSelector('.hud');
await page.keyboard.press('Escape'); await page.waitForSelector('.hub');
await page.click('.hub header nav button:text-is("Missions")'); await page.click('.missions > nav button:has-text("From the air")');
await page.click('.missions .list button:has-text("First flight")'); await page.click('.missions article .g-go'); await page.waitForSelector('.hud.air', { timeout: 60000 }); await step(10); await shot('game-air');
check((await state()).ride === 'helicopter', 'a mission from the air starts by helicopter');
await page.evaluate(() => { const c = window.sg.travel.flight.c; c.x = 2357; c.y = -8088; c.z = c.hold = 150; }); await step(5);
check((await save())?.found.merlion !== undefined && /1 of 4/.test(await page.innerText('.task')), 'a sight counts when it is flown past');
await page.keyboard.press('Escape'); await page.waitForSelector('.hub');

await to('explore');
await page.waitForFunction(() => window.sg.travel.active, null, { timeout: 60000 });
const back = await state();
check(back.ride === 'car' && Math.hypot(back.x - ride.x, back.y - ride.y) < 30, 'Explore goes on in the same car at the same place');
check(back.view === ride.view && back.auto === ride.auto && back.car === ride.car && !back.guest && !back.game, 'with its own camera, steering and colour');
await page.keyboard.press('Escape'); await page.waitForSelector('.pause'); await to('map'); await step(20);
const end = await state();
check(!end.ride && !end.game && end.look.dist > 500, 'the map opens above it');
const xp = (await save()).xp;
await to('game'); await page.waitForSelector('.hub');
check((await save()).xp === xp && await page.locator('.welcome').count() === 0, 'the game remembers the player');
await browser.close(); await server.close();
if (trouble.length) { console.error(`\n${trouble.join('\n')}`); process.exit(1); }
