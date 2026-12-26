import { describe, expect, it } from 'vitest';
import { BADGES } from '../game/core/badges';
import { areaShare, island, streak } from '../game/core/count';
import { currentTasks, left, theme, THEMES, week, weekly } from '../game/core/daily';
import { FLIGHTS, spot as lookout, SPOTS } from '../game/core/air';
import { AREAS, around, COURSES, course, place, PLACES, suits } from '../game/core/data';
import { COATS, how, ITEMS, met, prize } from '../game/core/garage';
import { link, metresAt, pack, rivalOf, secondsAt, STEP, unpack, type Rival } from '../game/core/ghost';
import { clues, inSeason, medal, medals, mission, MISSIONS, steps, today } from '../game/core/missions';
import { apply, fresh, levelOf, locked, revive, xpFor, type Happened, type Save } from '../game/core/progress';
import { beside, find, Guide, spot } from '../game/core/guide';
import type { Journey } from '../nav/planner';
import { planner } from './helpers/planner';
import { advance, begin, targets, type Sample } from '../game/core/session';

const NOW = Date.parse('2026-12-26T04:00:00Z');
const run = (s: Save, ...events: Happened[]) => events.reduce((a, e) => apply(a, e, NOW).save, s);
const at = (x: number, y: number, more: Partial<Sample> = {}): Sample => ({ mode: 'bicycle', x, y, dt: 1, m: 5, bumps: 0, here: [], fresh: [], ...more });

describe('what there is to find', () => {
  it('has a place for every id once, inside the island', () => {
    expect(place.size).toBe(PLACES.length);
    for (const p of PLACES) { expect(p.r, p.id).toBeGreaterThan(20); expect(Math.abs(p.x), p.id).toBeLessThan(30000); expect(p.by, p.id).toMatch(/^[cyb]+$/); if (p.kind === 'hidden') expect(p.clue, p.id).toBeTruthy(); }
  });
  it('finds what is near', () => {
    const p = place.get('merlion')!, all = around(p.x + 30, p.y, 400);
    expect(all[0].d).toBeLessThanOrEqual(30);
    expect(all.length).toBe(PLACES.filter((q) => Math.hypot(q.x - p.x - 30, q.y - p.y) <= 400).length);
  });
  it('has routes whose gates lie on them, up to the end', () => {
    for (const c of COURSES) {
      const near = ([x, y]: number[]) => { let d = Infinity; for (let i = 2; i < c.line.length; i += 2) { const ax = c.line[i - 2], ay = c.line[i - 1], ex = c.line[i] - ax, ey = c.line[i + 1] - ay, f = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1))); d = Math.min(d, Math.hypot(ax + ex * f - x, ay + ey * f - y)); } return d; };
      for (const g of c.gates) expect(near(g), c.id).toBeLessThan(3);
      expect(near(c.start), c.id).toBeLessThan(15);
    }
  });
});

describe('missions', () => {
  it('can all be done', () => {
    expect(mission.size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      if (m.goal.type === 'visit') { for (const id of m.goal.places) { const p = place.get(id); expect(p, `${m.id}: ${id}`).toBeTruthy(); expect(m.modes.some((w) => p!.by.includes(w === 'boat' ? 'b' : w === 'car' ? 'c' : 'y')), `${m.id}: ${id}`).toBe(true); } expect(m.goal.n ?? 0).toBeLessThanOrEqual(m.goal.places.length); }
      if (m.goal.type === 'route') expect(m.modes).toContain(course.get(m.goal.course)!.mode);
      if (m.after) expect(mission.has(m.after)).toBe(true);
      expect(steps(m)).toBeGreaterThan(0);
    }
  });
  it('gives better medals for less time', () => {
    for (const c of COURSES) { const [b, s, g] = medals(c); expect(b).toBeGreaterThan(s); expect(s).toBeGreaterThan(g); expect(medal(c, g)).toBe(3); expect(medal(c, b + 1)).toBe(0); if (c.free) expect(g, c.id).toBeGreaterThan(c.free); }
  });
  it('runs seasons over New Year, by the date in Singapore', () => {
    const m = mission.get('christmas')!;
    expect(inSeason(m, Date.parse('2026-12-31T20:00:00Z'))).toBe(true);
    expect(inSeason(m, Date.parse('2026-07-01T00:00:00Z'))).toBe(false);
    expect(today(Date.parse('2026-12-31T17:00:00Z'))).toBe('2027-01-01');
  });
  it('counts visits in any order and ends with the last one', () => {
    const m = mission.get('first')!, ids = m.goal.type === 'visit' ? [...m.goal.places].reverse() : [];
    let a = begin(m), done = false;
    for (const id of ids) { const p = place.get(id)!, r = advance(a, at(p.x, p.y, { here: [id] })); a = r.a; done = !!r.done; expect(r.tick).toBe(p.name); }
    expect(done).toBe(true);
    expect(targets(a, 0, 0, fresh(NOW, 'a'))).toHaveLength(0);
  });
  it('takes gates only in order', () => {
    const m = mission.get('loop')!, c = course.get('bicycle:marina')!;
    let a = begin(m);
    a = advance(a, at(...c.gates[3])).a; expect(a.gate).toBe(0);
    for (const g of c.gates) a = advance(a, at(...g)).a;
    expect(a.gate).toBe(c.gates.length);
  });
  it('fails a clean one on a bump, and ignores the wrong craft', () => {
    const m = mission.get('faber')!;
    expect(advance(begin(m), at(0, 0, { mode: 'car', bumps: 1 })).failed).toBeTruthy();
    expect(advance(begin(m), at(0, 0, { mode: 'bicycle', bumps: 1 })).failed).toBeUndefined();
  });
});

describe('missions from the air', () => {
  const fly = (x: number, y: number, more: object = {}) => at(x, y, { mode: 'helicopter', air: { z: 120, above: 110, landed: false, shot: [], ...more } });
  it('name places that exist, and hide only what has a clue', () => {
    expect(lookout.size).toBe(SPOTS.length);
    for (const m of MISSIONS) if (m.goal.type === 'air') { for (const id of m.goal.places) { expect(lookout.has(id), id).toBe(true); expect(!!lookout.get(id)!.clue, id).toBe(!!m.goal.secret); } expect(steps(m)).toBeLessThanOrEqual(m.goal.places.length); expect(m.modes).toEqual(['helicopter']); }
  });
  it('count a sight only from near and not too high', () => {
    const m = mission.get('wings')!, p = lookout.get('a-mbs')!, a = begin(m);
    expect(advance(a, fly(p.x, p.y, { above: 900 })).a.got).toEqual([]); expect(advance(a, fly(p.x + 2000, p.y)).a.got).toEqual([]);
    expect(advance(a, fly(p.x + 100, p.y)).tick).toBe(p.name); expect(advance(a, at(p.x, p.y, { mode: 'car' })).a.got).toEqual([]);
  });
  it('want a landing, a picture, and a ring at its own height', () => {
    const land = begin(mission.get('landings')!), l = lookout.get('l-padang')!; expect(advance(land, fly(l.x, l.y)).a.got).toEqual([]); expect(advance(land, fly(l.x, l.y, { landed: true, above: 0 })).a.got).toEqual(['l-padang']);
    let a = begin(mission.get('postcards')!); a = advance(a, fly(0, 0)).a; expect(a.got).toEqual([]);
    for (const id of ['a-mbs', 'a-flyer', 'a-cbd', 'a-durian']) { const r = advance(a, fly(0, 0, { shot: [id] })); a = r.a; if (id === 'a-durian') expect(r.done).toBe(true); }
    const c = course.get('helicopter:bay')!, ring = begin(mission.get('rings')!), [x, y] = c.gates[0];
    expect(advance(ring, fly(x, y, { z: c.high![0] + 120 })).a.gate).toBe(0); expect(advance(ring, fly(x, y, { z: c.high![0] })).a.gate).toBe(1);
  });
  it('tell what is left of the secrets by clue, never by arrow', () => {
    const m = mission.get('lookouts')!; expect(targets(begin(m), 0, 0, fresh(NOW, 'a'))).toEqual([]); expect(clues(m, ['s-clover'])).toHaveLength(4);
  });
  it('have routes with a height for every point and gate', () => {
    for (const c of FLIGHTS) { expect(c.z).toHaveLength(c.line.length / 2); expect(c.high).toHaveLength(c.gates.length); for (const z of c.z!) { expect(z, c.id).toBeGreaterThan(50); expect(z, c.id).toBeLessThan(200); } }
  });
  it('give a helicopter to old saves too, and count no clean kilometres in the air', () => {
    const old = JSON.parse(JSON.stringify(fresh(NOW, 'a'))) as Save; delete old.vehicles.tourer; delete old.ride.helicopter;
    const s = revive(old, NOW, 'b')!; expect(s.vehicles.tourer).toBeTruthy(); expect(s.ride.helicopter).toBe('tourer');
    const f = run(s, { type: 'moved', mode: 'helicopter', m: 9000 }); expect(f.clean).toBe(0); expect(f.metres.helicopter).toBe(9000);
  });
});

describe('progress', () => {
  it('pays for a place once', () => {
    const one = run(fresh(NOW, 'a'), { type: 'reached', place: 'merlion' }), two = run(one, { type: 'reached', place: 'merlion' });
    expect(one.xp).toBeGreaterThan(0); expect(two.xp).toBe(one.xp); expect(one.badges.start).toBe(NOW);
  });
  it('pays for whole kilometres however they are cut up', () => {
    const a = run(fresh(NOW, 'a'), ...Array.from({ length: 100 }, () => ({ type: 'moved', mode: 'boat', m: 25.5 }) as const)), b = run(fresh(NOW, 'a'), { type: 'moved', mode: 'boat', m: 2550 });
    expect(a.xp).toBe(b.xp);
    expect(run(a, { type: 'moved', mode: 'boat', m: NaN }).metres.boat).toBeCloseTo(2550);
  });
  it('pays less for playing again, and the difference for a better medal', () => {
    const c = course.get('car:orchard')!, [bronze, , gold] = medals(c), m = mission.get('orchard')!;
    const xp = (s: Save, secs: number) => { const r = apply(s, { type: 'done', mission: 'orchard', secs, knocks: 0 }, NOW); return [r.save, r.gains.find((g) => g.kind === 'mission')!.xp] as const; };
    const [s1, x1] = xp(fresh(NOW, 'a'), bronze), [s2, x2] = xp(s1, bronze - 5), [s3, x3] = xp(s2, gold);
    const k = theme(NOW).cats.includes('drive') ? 2 : 1;
    expect([x1, x2, x3]).toEqual([1.15, 0.1, 0.3].map((f) => k * Math.round(m.xp * f)));
    expect(s3.missions.orchard).toMatchObject({ n: 3, medal: 3, best: gold });
    expect(xp(s3, bronze)[0].missions.orchard).toMatchObject({ medal: 3, best: gold });
  });
  it('completes an area, and the whole island', () => {
    const [name, list] = [...AREAS].sort((a, b) => a[1].length - b[1].length)[0];
    const s = run(fresh(NOW, 'a'), ...list.map((p) => ({ type: 'reached', place: p.id }) as const));
    expect(areaShare(s, name)).toBe(1); expect(s.badges.area).toBe(NOW);
    const all = run(fresh(NOW, 'a'), ...PLACES.map((p) => ({ type: 'reached', place: p.id }) as const));
    expect(island(all)).toBe(1); expect(all.badges.island).toBe(NOW);
  });
  it('has levels that take longer and longer', () => {
    for (let l = 1; l < 40; l++) { expect(levelOf(xpFor(l))).toBe(l); expect(xpFor(l + 2) - xpFor(l + 1)).toBeGreaterThan(xpFor(l + 1) - xpFor(l)); }
  });
  it('leaves the save before it alone', () => {
    const s = fresh(NOW, 'a'), copy = JSON.stringify(s);
    run(s, { type: 'moved', mode: 'car', m: 5000 }, { type: 'reached', place: 'merlion' }, { type: 'done', mission: 'first', secs: 100, knocks: 0 });
    expect(JSON.stringify(s)).toBe(copy);
  });
  it('keeps badges and missions out of reach until they are earned', () => {
    const s = fresh(NOW, 'a');
    for (const b of BADGES) expect(b.have(s), b.id).toBeLessThan(b.need);
    for (const m of MISSIONS) if (m.after) expect(locked(s, m)).toContain(mission.get(m.after)!.name);
  });
  it('counts days in a row by the calendar in Singapore', () => {
    let s = fresh(NOW, 'a');
    for (const d of [2, 1, 0]) s = apply(s, { type: 'reached', place: PLACES[d].id }, NOW - d * 86400e3).save;
    expect(streak(s, NOW)).toBe(3); expect(streak(s, NOW + 86400e3)).toBe(3); expect(streak(s, NOW + 2 * 86400e3)).toBe(0);
  });
});

describe('challenges', () => {
  it('are the same for everybody on one day, change with it, and can be done', () => {
    expect(currentTasks(NOW).map((t) => t.key)).toEqual(currentTasks(NOW + 3600e3).map((t) => t.key));
    const names = new Set<string>();
    for (let d = 0; d < 60; d++) { const t = currentTasks(NOW + d * 86400e3); expect(t).toHaveLength(6); expect(new Set(t.map((x) => x.key)).size).toBe(6); t.forEach((x) => names.add(x.name)); }
    expect(names.size).toBeGreaterThan(20);
  });
  it('begin at midnight and on Monday in Singapore', () => {
    expect(week(NOW)).toBe('2026-12-21');
    expect(left(NOW, false)).toBe(12 * 3600e3); expect(left(NOW, true)).toBe(36 * 3600e3);
  });
  it('pay once', () => {
    const far = { type: 'moved', mode: 'bicycle', m: 30000 } as const, r = apply(run(fresh(NOW, 'a'), { type: 'moved', mode: 'car', m: 30000 }), far, NOW);
    const again = apply(r.save, far, NOW);
    expect(Object.keys(r.save.tasks).length).toBeGreaterThan(0); expect(again.gains.filter((g) => g.kind === 'task')).toHaveLength(0);
  });
});

describe('the week', () => {
  it('has a theme that pays double, and all of them take turns', () => {
    const seen = THEMES.map((_, i) => theme(NOW + i * 7 * 86400e3).id);
    expect(new Set(seen).size).toBe(THEMES.length); expect(theme(NOW)).toBe(theme(NOW - 2 * 86400e3));
    const garden = NOW + seen.indexOf('garden') * 7 * 86400e3, park = PLACES.find((p) => p.kind === 'park')!.id, xp = (now: number) => apply(fresh(now, 'a'), { type: 'reached', place: park }, now).gains[0].xp;
    expect(xp(garden)).toBe(2 * xp(garden + 7 * 86400e3));
  });
  it('has a route against the clock', () => { for (let w = 0; w < 30; w++) expect(weekly(NOW + w * 7 * 86400e3).goal).toMatchObject({ type: 'route', timed: true }); });
});

describe('the garage', () => {
  it('starts with one of each, and everything else can be won', () => {
    const s = fresh(NOW, 'a');
    for (const i of ITEMS) { expect(!!s.vehicles[i.id], i.id).toBe(!i.need); if (i.need) expect(how(i.need)).toBeTruthy(); }
    for (const c of COATS) { expect(met(s, c.need)).toBe(false); if ('badge' in c.need) expect(BADGES.some((b) => b.id === (c.need as { badge: string }).badge)).toBe(true); }
  });
  it('gets the prize of a mission, once', () => {
    const e = { type: 'done', mission: 'faber', secs: 400, knocks: 0 } as const, a = apply(fresh(NOW, 'a'), e, NOW), b = apply(a.save, e, NOW);
    expect(prize('faber')!.id).toBe('suv'); expect(a.save.vehicles.suv).toBe(NOW); expect(a.gains.some((g) => g.kind === 'vehicle')).toBe(true); expect(b.gains.some((g) => g.kind === 'vehicle')).toBe(false);
  });
  it('gets a boat by sailing it, and nothing else that way', () => {
    const s = run(fresh(NOW, 'a'), { type: 'aboard', vehicle: 'launch' }, { type: 'aboard', vehicle: 'luxury' });
    expect(s.vehicles.launch).toBe(NOW); expect(s.vehicles.luxury).toBeUndefined();
  });
});

describe('ghosts', () => {
  const c = course.get('bicycle:marina')!, secs = 700, ride = Array.from({ length: secs / STEP }, (_, i) => Math.round((c.m * (i + 1) * STEP) / secs)), rival: Rival = { mission: 'loop', name: 'Tan & Co', avatar: 'cat', colour: '#ff8fa6', secs, run: pack(ride) };
  it('fit into a short text and come back', () => {
    expect(unpack(pack(ride))).toEqual(ride); expect(unpack(pack([5, 5, 200, 263, 326]))).toEqual([5, 5, 200, 263, 326]); expect(rival.run.length).toBeLessThan(400); expect(unpack('!!')).toEqual([]);
  });
  it('are where they were, and tell when', () => {
    expect(metresAt(ride, 0, secs, c.m)).toBe(0); expect(metresAt(ride, 350, secs, c.m)).toBeCloseTo(c.m / 2, 0); expect(metresAt(ride, 9999, secs, c.m)).toBe(c.m);
    for (const s of [10, 333, 690]) expect(secondsAt(ride, metresAt(ride, s, secs, c.m), secs, c.m)).toBeCloseTo(s, 0);
  });
  it('travel in a link', () => { expect(rivalOf(link(rival))).toEqual(rival); });
  it('are refused when nobody can have ridden them', () => {
    for (const bad of [{ secs: 60, run: pack(ride.slice(0, 30)) }, { mission: 'five' }, { mission: 'none' }, { run: '' }, { run: pack(ride.slice(0, 20)) }, { avatar: 'x"y' }, { colour: '#red' }, { secs: NaN }]) expect(rivalOf(link({ ...rival, ...bad })), JSON.stringify(bad).slice(0, 60)).toBeNull();
    expect(rivalOf('#race=')).toBeNull(); expect(rivalOf('#race=loop~700~cat~ff8fa6~%E0%A4%A~AAAA')).toBeNull();
    expect(rivalOf(link({ ...rival, name: ' \u202e' + 'x'.repeat(50) }))!.name).toBe('x'.repeat(20));
  });
  it('stay with the best ride only', () => {
    const done = (secs: number, r: string) => ({ type: 'done', mission: 'loop', secs, knocks: 0, run: r }) as const;
    expect(run(fresh(NOW, 'a'), done(700, 'A'), done(600, 'B'), done(650, 'C')).missions.loop).toMatchObject({ best: 600, run: 'B', n: 3 });
  });
});

describe('a stored save', () => {
  it('comes back as it was', () => {
    const s = { ...run(fresh(NOW, 'a'), { type: 'named', name: ' Mei ', avatar: 'cat', colour: '#fff' }, { type: 'reached', place: 'merlion' }), active: begin(mission.get('loop')!) };
    expect(revive(JSON.parse(JSON.stringify(s)), NOW, 'b')).toEqual(s); expect(s.name).toBe('Mei');
  });
  it('survives damage', () => {
    expect(revive(null, NOW, 'b')).toBeNull(); expect(revive({ v: 9 }, NOW, 'b')).toBeNull();
    const s = revive({ v: 1, xp: 'much', found: { merlion: 1, atlantis: 2 }, metres: [], active: { id: 'gone', got: [] }, log: null }, NOW, 'b')!;
    expect(s.xp).toBe(0); expect(s.found).toEqual({ merlion: 1 }); expect(s.metres).toEqual({}); expect(s.active).toBeNull(); expect(s.log).toEqual([]);
    for (const m of [{ type: 'moved', mode: 'car', m: 10 }, { type: 'reached', place: 'mbs' }] as const) expect(() => apply(s, m, NOW)).not.toThrow();
  });
});

describe('the way to a goal', () => {
  const P = planner();
  it('comes near enough to count, by car and by bicycle', async () => {
    const tried = new Set<string>();
    for (const craft of ['car', 'bicycle'] as const) for (const m of MISSIONS) {
      if (m.goal.type !== 'visit' || !m.modes.includes(craft)) continue;
      let at = m.start ?? { x: 2700, y: -7900, heading: 0 };
      for (const id of m.goal.places) {
        if (tried.has(`${craft} ${id}`) || !suits(place.get(id)!, craft)) continue;
        tried.add(`${craft} ${id}`);
        const p = place.get(id)!;
        if (Math.hypot(p.x - at.x, p.y - at.y) < p.r + 30) continue; // as good as there
        const w = await find(P, craft, at, p);
        expect(w, `${craft} to ${id}`).toBeTruthy();
        const end = spot(w!, Infinity), near = beside(w!, p.x, p.y).d;
        // Where no road comes near enough, the end of the way counts, see Guide.arrived
        expect(Math.min(near - p.r, Math.hypot(end.x - p.x, end.y - p.y) - p.r - 70), `${craft} to ${id}`).toBeLessThan(0);
        at = { x: end.x, y: end.y, heading: 0 };
      }
    }
  }, 60000);
  it('never starts against a one-way road, but turns round', async () => {
    // Orchard Boulevard runs to the north-west here
    const at = { x: -208, y: -6251, heading: 2.5 };
    const edge = (await P.plan('bicycle', { ...at, heading: 2.5 + Math.PI }, place.get('n-somerset')!))!.edges[0];
    const w = (await find(P, 'bicycle', { ...at, edge }, place.get('n-somerset')!))!, a = spot(w, 10);
    expect(Math.sin(2.5) * (a.x - at.x) + Math.cos(2.5) * (a.y - at.y)).toBeLessThan(-5);
    expect(w.edges.has(edge)).toBe(true);
  }, 20000);
  /** A straight way from wherever one is, that counts how often it is asked for. */
  const ways = { n: 0, none: false, plan(_: unknown, from: { x: number; y: number }, to: { x: number; y: number }) { this.n++; return Promise.resolve(this.none ? null : ({ route: { points: Float32Array.from([from.x, from.y, to.x, to.y]) }, edges: ['a'] } as unknown as Journey)); } };
  const goal = { id: 'g', name: 'G', x: 0, y: 1000, r: 50 }, later = () => new Promise((ok) => setTimeout(ok, 0));
  it('is planned once, and again only off the way or on the road beside it', async () => {
    const g = new Guide(ways), ride = async (x: number, y: number, edge = 'a', n = 1) => { for (let i = 0; i < n; i++) { g.update(0.5, 'car', { x, y, heading: 0, edge }, goal); await later(); } };
    ways.n = 0; await ride(0, 0, 'a', 10); expect(ways.n).toBe(1);
    await ride(3, 100, 'a', 10); expect(ways.n).toBe(1); expect(g.s).toBeCloseTo(100, 0);
    expect(g.aim('car', 10, goal)).toMatchObject({ x: 0, left: 900 });
    await ride(3, 110, 'b', 2); expect(ways.n).toBe(1); await ride(3, 110, 'b', 3); expect(ways.n).toBe(2);
    await ride(80, 200, 'a', 8); expect(ways.n).toBe(3);
    // Against the traffic nobody is on the way, however near it is
    for (let i = 0; i < 8; i++) { g.update(0.5, 'car', { x: 80, y: 210, heading: 3, edge: 'a', against: true }, goal); await later(); }
    expect(ways.n).toBeGreaterThan(3);
    g.update(0.5, undefined, { x: 0, y: 0, heading: 0 }, goal); expect(g.way).toBeNull(); expect(g.aim('car', 10, goal)).toBeNull();
  });
  it('is not asked for again and again where there is none', async () => {
    const g = new Guide(ways); ways.n = 0; ways.none = true;
    for (let i = 0; i < 40; i++) { g.update(0.5, 'car', { x: 0, y: i, heading: 0 }, goal); await later(); }
    ways.none = false; expect(ways.n).toBe(3); expect(g.way).toBeNull();
  });
  it('ends at a place that no road comes near enough to', async () => {
    const g = new Guide({ plan: async () => ({ route: { points: Float32Array.from([0, 0, 0, 100]) }, edges: ['a'] }) as unknown as Journey }), far = { id: 'ion', name: 'ION', x: 0, y: 160, r: 50 };
    for (const y of [0, 50, 95]) { g.update(4, 'car', { x: 0, y, heading: 0, edge: 'a' }, far); await later(); expect(g.arrived(far)).toBe(y === 95); }
  });
});
