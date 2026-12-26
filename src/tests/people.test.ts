import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Crowd, K, mayCross, Paths, readPaths, rolls, type Path } from '../city/people/crowd';
import { bake, BONES, CLIPS, SEAT, WIDTH } from '../city/people/gait';
import { guests } from '../city/people/guests';
import { LAP, PLAY, players, round } from '../city/people/playing';
import { ball, BALL, play, RIM, SPOTS, TURN } from '../city/people/hoops';
import { party } from '../city/people/residents';
import { FURNITURE } from '../engine/estate';
import { polygons } from '../engine/geometry';
import { boxOf, columns, coresOf, isHDB, runs, styleOf } from '../engine/solids';
import { Shoppers } from '../city/people/shoppers';
import { LOOKS } from '../city/people/looks';
import { jointsOf, slices } from '../city/people/rider';
import { HANDLE, PUSH } from '../city/people/wheels';
import { UMBRELLA, withUmbrella } from '../city/people/umbrella';
import type { City } from '../city/types';
import { parseContainer } from '../data/container';
import { readLanes, Traffic } from '../city/traffic/drive';
import { signal } from '../engine/signals';
import { Network } from '../travel/network';

const root = new URL('../../public/city/people/', import.meta.url);
const bin = (f: string) => parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL(f, root)))).buffer as ArrayBuffer);
const casts = [0, 1, 2, 3].map((i) => bin(`cast_${i}.bin`));
const dice = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const straight = (a: number, b: number, x0: number, x1: number, kind: number, busy = 5): Path => ({ a, b, kind, p: new Float32Array([x0, 0, (x0 + x1) / 2, 0, x1, 0]), d: new Float32Array([0, (x1 - x0) / 2, x1 - x0]), long: x1 - x0, room: 0.6, left: 0.9, right: 0.9, stand: new Float32Array(), busy, group: 3, phase: 0 });

describe('people', () => {
  it('have four levels of detail each, light enough for a crowd', () => {
    const each = casts.flatMap((s) => slices(s));
    expect(each.length).toBe(LOOKS.length * 4);
    each.forEach((l, i) => expect(l.indices / 3).toBeLessThan([6000, 1600, 420, 200][i % 4]));
  });
  it('walk with one foot on the ground, which does not slide', () => {
    for (let n = 0; n < LOOKS.length; n++) {
      const s = casts[n >> 2], joints = jointsOf(s, n % 4), { data, stride } = bake(joints), leg = joints[BONES.indexOf('upperLeg.R')].y;
      expect(stride / leg).toBeGreaterThan(1.1); expect(stride / leg).toBeLessThan(1.9);
      const at = (row: number, bone: string, p: THREE.Vector3) => { const o = (row * WIDTH + BONES.indexOf(bone) * 3) * 4, r = (k: number) => data[o + k * 4] * p.x + data[o + k * 4 + 1] * p.y + data[o + k * 4 + 2] * p.z + data[o + k * 4 + 3]; return new THREE.Vector3(r(0), r(1), r(2)); };
      // While the right foot is flat, its place on the ground moves back exactly as fast as the body moves on
      const ankle = joints[BONES.indexOf('foot.R')], f = CLIPS.walk.frames;
      const z = [4, 6, 8, 10].map((i) => at(i, 'foot.R', ankle).z - (stride * i) / f);
      expect(Math.max(...z) - Math.min(...z)).toBeLessThan(0.05);
      for (let row = 0; row < CLIPS.sit.from; row++) {
        const head = at(row, 'head', joints[4]);
        expect(head.y).toBeGreaterThan(joints[4].y * 0.93); expect(Math.abs(head.x)).toBeLessThan(0.1);
        const toe = joints[BONES.indexOf('toe.R')];
        expect(at(row, 'foot.R', new THREE.Vector3(toe.x, 0, toe.z)).y).toBeGreaterThan(-0.001);
      }
    }
  });
  it('run with both feet off the ground between two steps', () => {
    for (let n = 0; n < LOOKS.length; n++) {
      if (!LOOKS[n].sport) continue;
      const joints = jointsOf(casts[n >> 2], n % 4), { data, running, stride } = bake(joints), low: number[] = [];
      expect(running / stride).toBeGreaterThan(1.25); expect(running / stride).toBeLessThan(2.2);
      for (let row = CLIPS.run.from; row < CLIPS.run.from + CLIPS.run.frames; row++) {
        const y = (bone: string, x: number, h: number, z: number) => { const o = (row * WIDTH + BONES.indexOf(bone) * 3 + 0) * 4 + 4; return data[o] * x + data[o + 1] * h + data[o + 2] * z + data[o + 3]; };
        low.push(Math.min(...['L', 'R'].flatMap((s) => { const a = joints[BONES.indexOf(`foot.${s}`)], b = joints[BONES.indexOf(`toe.${s}`)]; return [y(`foot.${s}`, a.x, 0, a.z), y(`foot.${s}`, b.x, 0, b.z)]; })));
      }
      expect(Math.min(...low)).toBeGreaterThan(-0.01); expect(Math.max(...low)).toBeGreaterThan(0.03); expect(Math.max(...low)).toBeLessThan(0.2);
    }
  });
  it('hold an umbrella upright over their head, clear of it and of their body', () => {
    for (let n = 0; n < LOOKS.length; n++) {
      if (LOOKS[n].child) continue;
      const joints = jointsOf(casts[n >> 2], n % 4), { data } = bake(joints), head = joints[BONES.indexOf('head')], bare = new THREE.BufferGeometry(), tall = head.y + 0.22;
      const one = (name: string, size: number, v: number[]) => bare.setAttribute(name, new THREE.BufferAttribute(new Float32Array(v), size));
      one('position', 3, [0, tall, 0]); one('normal', 3, [0, 1, 0]); one('aRgb', 3, [0, 0, 0]); one('uv', 2, [0, 0]); one('aBone', 3, [4, 4, 4]); one('aWeight', 3, [255, 0, 0]); one('aPart', 1, [0]); one('aNear', 1, [0]);
      bare.setIndex(new THREE.BufferAttribute(new Uint32Array([0, 0, 0]), 1));
      const g = withUmbrella(bare, data, joints), at = g.getAttribute('position'), bone = g.getAttribute('aBone'), part = g.getAttribute('aPart');
      expect(g.index!.count / 3).toBeLessThan(100);
      const move = (row: number, b: number, p: THREE.Vector3) => { const o = (row * WIDTH + b * 3) * 4, r = (k: number) => data[o + k * 4] * p.x + data[o + k * 4 + 1] * p.y + data[o + k * 4 + 2] * p.z + data[o + k * 4 + 3]; return new THREE.Vector3(r(0), r(1), r(2)); };
      for (const c of [CLIPS.walkHold, CLIPS.hold]) for (let row = c.from; row < c.from + c.frames; row++) {
        const top = move(row, 4, new THREE.Vector3(head.x, tall, head.z)), cloth = [];
        for (let i = 1; i < at.count; i++) { expect(part.getX(i)).toBe(UMBRELLA); const p = move(row, bone.getX(i), new THREE.Vector3().fromBufferAttribute(at, i)); if (i <= 34) cloth.push(p); }
        // There is cloth over the whole head, with room between
        const tent = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), ...cloth]), tri = [...g.index!.array].slice(3).filter((_, k, a) => a.slice(k - (k % 3), k - (k % 3) + 3).every((v) => v <= 34));
        tent.setIndex(tri);
        const mesh = new THREE.Mesh(tent, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
        for (const [x, z] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.14], [0, -0.14]]) {
          const [hit] = new THREE.Raycaster(new THREE.Vector3(top.x + x, top.y - 0.3, top.z + z), new THREE.Vector3(0, 1, 0)).intersectObject(mesh);
          expect(hit?.point.y ?? 0, `${LOOKS[n].id} ${x} ${z}`).toBeGreaterThan(top.y + 0.02);
        }
        // The hand stays on the stick
        const hand = move(row, BONES.indexOf('hand.R'), joints[BONES.indexOf('hand.R')]), foot = move(row, bone.getX(at.count - 1), new THREE.Vector3().fromBufferAttribute(at, at.count - 2));
        expect(hand.distanceTo(foot)).toBeLessThan(0.17);
      }
    }
  });
  it('sit on a seat with their feet on the floor', () => {
    for (let n = 0; n < LOOKS.length; n++) {
      if (LOOKS[n].child) continue;
      const joints = jointsOf(casts[n >> 2], n % 4), { data } = bake(joints);
      for (let row = CLIPS.sit.from; row < CLIPS.run.from; row++) {
        const at = (bone: string, p: THREE.Vector3) => { const o = (row * WIDTH + BONES.indexOf(bone) * 3) * 4, r = (k: number) => data[o + k * 4] * p.x + data[o + k * 4 + 1] * p.y + data[o + k * 4 + 2] * p.z + data[o + k * 4 + 3]; return new THREE.Vector3(r(0), r(1), r(2)); };
        const hip = joints[BONES.indexOf('upperLeg.R')], knee = joints[BONES.indexOf('lowerLeg.R')], foot = joints[BONES.indexOf('foot.R')], hand = joints[BONES.indexOf('hand.L')];
        expect(at('upperLeg.R', hip).y).toBeGreaterThan(SEAT + 0.03); expect(at('upperLeg.R', hip).y).toBeLessThan(SEAT + 0.16);
        expect(at('upperLeg.R', knee).z).toBeLessThan(-0.3); expect(at('lowerLeg.R', foot).y).toBeLessThan(0.16);
        // Hands lie on the table or the lap, not in it
        if (row >= CLIPS.eat.from) expect(at('lowerArm.L', hand).y).toBeGreaterThan(0.75);
        else expect(at('lowerArm.L', hand).y).toBeGreaterThan(SEAT + 0.1);
      }
    }
  });
  it('walk on paths that join up, across tiles as well', () => {
    const p = new Paths(async () => [], () => false);
    for (const k of ['0_-5', '1_-5', '0_-6', '1_-6']) { const [x, y] = k.split('_').map(Number); p.add(k, readPaths(bin(`walk_${k}.bin`), x, y)); }
    const loose = [...p.at.values()].filter((l) => l.length < 2).length;
    expect(p.at.size).toBeGreaterThan(1000);
    expect(loose / p.at.size).toBeLessThan(0.45);
    expect([...p.at.values()].some((l) => new Set(l.map((e) => Math.floor(e.p[0] / 1500))).size > 1)).toBe(true);
  });
  it('use footbridges without meeting those below', () => {
    const paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice()), low = straight(1, 2, 0, 80, K.PATH, 20), high = { ...straight(3, 4, 0, 80, K.PATH, 20), up: new Float32Array([0, 6, 6]) };
    paths.add('0_0', [low, high]);
    let above = 0, close = 0;
    for (let t = 0; t < 60; t += 0.05) {
      crowd.update(0.05, t, 40, 0, 170, 30, 1);
      for (const a of crowd.all) if (a.up > 3) { above++; expect(a.e).toBe(high); if (crowd.all.some((b) => b.e === low && Math.hypot(a.x - b.x, a.y - b.y) < 0.3)) close++; } else if (a.e === low) expect(a.up).toBe(0);
    }
    expect(above).toBeGreaterThan(100); expect(close).toBeGreaterThan(0);
  });
  it('walk round a bicycle or a car that stands on the crossing', () => {
    for (const car of [{ w: 0.7, l: 1.8 }, { w: 1.8, l: 4.6 }]) {
      const paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice()), over = straight(2, 3, 40, 56, K.PLAIN, 60);
      paths.add('0_0', [straight(1, 2, 0, 40, K.PATH), over, straight(3, 4, 56, 96, K.PATH)]);
      let on = 0, held = 0, inside = 0;
      for (let t = 0; t < 200; t += 0.05) {
        crowd.update(0.05, t, 48, 0, 170, 14, 1, [{ x: 48, y: 0.4, heading: 0, speed: 0, ...car }]);
        for (const w of crowd.all) if (w.e === over) { on++; if (w.speed < 0.2) held++; if (Math.abs(w.x - 48) < car.w / 2 + 0.05 && Math.abs(w.y - 0.4) < car.l / 2 + 0.05) inside++; }
      }
      expect(on).toBeGreaterThan(1000); expect(held / on).toBeLessThan(0.03); expect(inside / on).toBeLessThan(0.01);
    }
  });
  it('go down into a station and come out of it', () => {
    const paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice()), down = { ...straight(2, 3, 60, 70, K.PATH, 60), up: new Float32Array([0, 0, -3]), well: 3, steps: 5 };
    paths.add('0_0', [straight(1, 2, 0, 60, K.PATH, 10), down]);
    const seen = new Set<object>(), low = new Map<object, number>();
    let out = 0, gone = 0, on = 0, wrong = 0;
    for (let t = 0; t < 120; t += 0.05) {
      crowd.update(0.05, t, 30, 0, 170, 12, 1);
      for (const w of crowd.all) { if (!seen.has(w) && w.up < -2 && w.way < 0) out++; seen.add(w); if (w.up < -2.5 && w.way > 0) low.set(w, t); if (w.up < -1) { on++; if (w.y * w.way < 0.3) wrong++; } }
    }
    for (const w of low.keys()) if (!crowd.all.includes(w as never)) gone++;
    expect(out).toBeGreaterThan(2); expect(gone).toBeGreaterThan(2);
    // Down on one escalator and up on the other
    expect(wrong / on).toBeLessThan(0.02);
  });
  it('look at shops in small numbers, never inside each other, and not the same ones all day', async () => {
    const at = { x: 1791, y: -2928 }, near = at, city = { load: async (f: string) => bin(f), focus: near, night: 0, ground: () => 0 } as unknown as City, shoppers = new Shoppers(city);
    const look = (t: number) => { shoppers.update(1, t); return [...guests.get('shoppers')!]; };
    look(0); await new Promise((ok) => setTimeout(ok));
    const first = look(1), later = look(1000);
    expect(first.length).toBeGreaterThan(5); expect(first.length).toBeLessThan(26);
    for (const l of [first, later]) l.forEach((a, i) => l.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.58)));
    expect(later.filter((g) => !first.includes(g)).length).toBeGreaterThan(2);
    // Whoever is close by does not vanish
    for (const g of first) if (Math.hypot(g.x - at.x, g.y - at.y) < 38) expect(later).toContain(g);
    shoppers.clear();
  });
  it('wait in front of the lift doors, facing them', () => {
    let waits = 0, letters = 0;
    for (let k = 0; k < 400; k++) {
      const turned = k * 0.13, r = (k * 0.6180339) % 1;
      for (const kind of [FURNITURE.LIFT, FURNITURE.LETTERS]) {
        const who = party(100, -200, 12, turned, kind, r);
        if (who.length) { if (kind === FURNITURE.LIFT) waits++; else letters++; }
        for (const g of who) {
          const x = g.x - 100, y = g.y - 200, ahead = x * Math.sin(turned) + y * Math.cos(turned), side = x * Math.cos(turned) - y * Math.sin(turned);
          expect(ahead).toBeLessThan(-0.6); expect(ahead).toBeGreaterThan(-2); expect(Math.abs(side)).toBeLessThan(1.3); expect(Math.cos(g.heading - turned)).toBeGreaterThan(0.9);
        }
        who.forEach((a, i) => who.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.6)));
      }
    }
    expect(waits).toBeGreaterThan(150); expect(letters).toBeGreaterThan(40);
  });
  it('throw a ball through the hoop and catch it again', () => {
    let was = ball(0), through = 0;
    const joints = jointsOf(casts[0], 0), { data } = bake(joints);
    for (let t = 0; t < TURN * 3; t += 0.01) {
      const b = ball(t);
      expect(b[2]).toBeGreaterThan(BALL - 0.005);
      // Nothing jumps, and nothing flies faster than anybody throws
      expect(Math.hypot(b[0] - was[0], b[1] - was[1], b[2] - was[2]) / 0.01).toBeLessThan(11);
      if (was[2] >= RIM && b[2] < RIM) { through++; expect(Math.hypot(b[0], b[1])).toBeLessThan(0.23 - BALL + 0.02); }
      was = b;
      const busy = SPOTS.map((_, k) => play(t, k)).filter((p) => p.pose);
      expect(busy.length).toBeLessThan(2);
      SPOTS.forEach(([u, v], k) => {
        const p = play(t, k); if (p.pose !== 'throw' || p.at > 0.6 || p.at < 0.3) return;
        // The ball is at the fingers: the wrist is 0.1 to 0.2 m from its skin
        const c = CLIPS.throw, row = c.from + Math.min(c.frames - 1, Math.round(p.at * c.frames)), n = BONES.indexOf('hand.R'), o = (row * WIDTH + n * 3) * 4, h = joints[n], w = [0, 1, 2].map((i) => data[o + i * 4] * h.x + data[o + i * 4 + 1] * h.y + data[o + i * 4 + 2] * h.z + data[o + i * 4 + 3]);
        const l = Math.hypot(u, v), ahead = ((b[0] - u) * -u + (b[1] - v) * -v) / l;
        expect(Math.hypot(ahead + w[2], b[2] - w[1] - p.hop), `at ${p.at.toFixed(2)}`).toBeLessThan(0.42);
      });
    }
    expect(through).toBe(3);
  });
  it('push prams with their hands on the handle', () => {
    for (let n = 0; n < LOOKS.length; n++) {
      if (LOOKS[n].child) continue;
      const joints = jointsOf(casts[n >> 2], n % 4), { data } = bake(joints), b = BONES.indexOf('hand.R'), p = joints[b];
      for (const c of [CLIPS.walkPush, CLIPS.push]) for (let row = c.from; row < c.from + c.frames; row++) {
        // This is the wrist. The fist reaches further, forward and down
        const o = (row * WIDTH + b * 3) * 4, v = (k: number) => data[o + k * 4] * p.x + data[o + k * 4 + 1] * p.y + data[o + k * 4 + 2] * p.z + data[o + k * 4 + 3];
        expect(Math.abs(v(1) - HANDLE.y), LOOKS[n].id).toBeLessThan(0.11); expect(Math.abs(v(2) + PUSH - HANDLE.z), LOOKS[n].id).toBeLessThan(0.12);
      }
    }
  });
  it('take prams and wheelchairs along level ways only, and keep clear of them', () => {
    const paths = new Paths(async () => [], () => false), roll = dice(), stairs = { ...straight(2, 3, 40, 50, K.PATH, 20), up: new Float32Array([0, 3, 6]) }, ramp = { ...straight(2, 4, 40, 100, K.PATH, 20), up: new Float32Array([0, 2, 4]) };
    paths.add('0_0', [straight(1, 2, -60, 40, K.PATH, 20), stairs, ramp]);
    expect(rolls(stairs)).toBe(false); expect(rolls(ramp)).toBe(true);
    const seen = new Set<object>(), kinds = new Set<string>();
    let on = 0, close = 0, away = 0, moved = 0;
    const was = new Map<object, { x: number; y: number }>();
    // Nobody leaves these few paths, so begin anew now and then
    let crowd = new Crowd(paths, roll);
    for (let t = 0; t < 900; t += 0.05) {
      if (Math.round(t * 20) % 1200 === 0) crowd = new Crowd(paths, roll);
      crowd.update(0.05, t, 20, 0, 170, 30, 1);
      for (const w of crowd.all) {
        if (w.pushes && w.lead) { if (Math.abs(Math.hypot(w.x - w.lead.x, w.y - w.lead.y) - PUSH) > 0.01) away++; }
        if (!w.wheels) continue;
        seen.add(w); kinds.add(w.wheels); on++; expect(w.e).not.toBe(stairs);
        if (crowd.all.some((o) => o !== w && o.lead !== w && Math.abs(o.up - w.up) < 1 && Math.hypot(o.x - w.x, o.y - w.y) < 0.5)) close++;
        const b = was.get(w); if (b && Math.hypot(b.x - w.x, b.y - w.y) > 0.01) moved++;
        was.set(w, { x: w.x, y: w.y });
      }
    }
    expect(seen.size).toBeGreaterThan(3); expect(kinds.size).toBe(2); expect(away).toBe(0); expect(close / on).toBeLessThan(0.02); expect(moved / on).toBeGreaterThan(0.6);
  });
  it('sit on the stools and benches of a void deck, facing the table', () => {
    let tables = 0, benches = 0, empty = 0;
    for (let k = 0; k < 400; k++) {
      const turned = k * 0.13, r = (k * 0.6180339) % 1, at = party(100, -200, 12, turned, FURNITURE.TABLE, r), on = party(100, -200, 12, turned, FURNITURE.BENCH, r);
      if (at.length) tables++; else empty++;
      if (on.length) benches++;
      expect(at.length === 0 || (at.length >= 2 && at.length <= 4)).toBe(true);
      for (const g of at) {
        // As three.js turns the model about the vertical: back to where the stool is in it
        const x = g.x - 100, z = -(g.y - 200), lx = x * Math.cos(turned) + z * Math.sin(turned), lz = -x * Math.sin(turned) + z * Math.cos(turned);
        expect(Math.min(...[0, 1, 2, 3].map((i) => Math.hypot(lx - Math.cos((i / 4) * Math.PI * 2 + 0.78) * 0.82, lz - Math.sin((i / 4) * Math.PI * 2 + 0.78) * 0.82)))).toBeLessThan(0.01);
        expect(Math.hypot(g.x + Math.sin(g.heading) * 0.82 - 100, g.y + Math.cos(g.heading) * 0.82 - 200)).toBeLessThan(0.01);
        expect(g.up).toBe(12);
      }
      for (const g of on) { const x = g.x - 100, z = -(g.y - 200); expect(Math.abs(x * Math.cos(turned) + z * Math.sin(turned))).toBeLessThan(0.7); expect(Math.abs(-x * Math.sin(turned) + z * Math.cos(turned))).toBeLessThan(0.01); }
      for (const l of [at, on]) l.forEach((a, i) => l.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.8)));
    }
    expect(tables).toBeGreaterThan(100); expect(benches).toBeGreaterThan(100); expect(empty).toBeGreaterThan(50);
  });
  it('go round the slide without a jump, through a post, or into each other', () => {
    const half = { [PLAY.SMALL]: [2.6, 2.8], [PLAY.MIDDLE]: [4.2, 3.2], [PLAY.LARGE]: [5.5, 4] }, tower = { [PLAY.SMALL]: [0, -0.7], [PLAY.MIDDLE]: [-2.3, -0.6], [PLAY.LARGE]: [-3.4, -0.8] };
    for (const kind of [PLAY.SMALL, PLAY.MIDDLE, PLAY.LARGE]) for (let k = 0; k < 12; k++) {
      const heading = k * 0.7, all = players({ x: 50, y: -80, heading, kind }, k * 0.04), kids = all.filter((g) => g.behind !== undefined), [w, d] = half[kind], [tu, tv] = tower[kind];
      expect(kids.length).toBeGreaterThan(0);
      const own = (g: { x: number; y: number }) => { const x = g.x - 50, y = g.y + 80; return [x * Math.cos(heading) - y * Math.sin(heading), x * Math.sin(heading) + y * Math.cos(heading)]; };
      const was = kids.map(() => [NaN, 0, 0]);
      for (let t = 0; t < LAP + 0.1; t += 0.05) {
        kids.forEach((g, i) => {
          round(g, t + g.behind!);
          const [u, v] = own(g), old = was[i];
          // Within the room that the pipeline keeps free around the equipment
          expect(Math.abs(u)).toBeLessThan(w); expect(Math.abs(v)).toBeLessThan(d);
          if (!Number.isNaN(old[0])) expect(Math.hypot(u - old[0], v - old[1], g.z - old[2])).toBeLessThan(0.16);
          was[i] = [u, v, g.z];
          for (const a of [-0.62, 0.62]) for (const b of [-0.62, 0.62]) expect(Math.hypot(u - tu - a, v - tv - b)).toBeGreaterThan(0.3);
          if (g.pose === 'slide') expect(g.z).toBeGreaterThan(0);
        });
        all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeGreaterThan(0.6)));
      }
    }
  });
  it('sit on a slide, not in it', () => {
    for (let n = 0; n < LOOKS.length; n++) if (LOOKS[n].child) {
      const joints = jointsOf(casts[n >> 2], n % 4), { data } = bake(joints);
      for (let row = CLIPS.slide.from; row < CLIPS.slide.from + CLIPS.slide.frames; row++) {
        const at = (bone: string) => { const o = (row * WIDTH + BONES.indexOf(bone) * 3) * 4, p = joints[BONES.indexOf(bone)], r = (k: number) => data[o + k * 4] * p.x + data[o + k * 4 + 1] * p.y + data[o + k * 4 + 2] * p.z + data[o + k * 4 + 3]; return new THREE.Vector3(r(0), r(1), r(2)); };
        const hip = at('upperLeg.R'), foot = at('foot.R');
        expect(hip.y).toBeCloseTo(0.09, 2);
        // The steepest part drops 0.65 m for every metre ahead
        expect(foot.z - hip.z).toBeLessThan(-0.4); expect(foot.y).toBeGreaterThan((foot.z - hip.z) * 0.65);
      }
    }
  });
  it('stand about only to talk, face to face, or to look at a phone', () => {
    const paths = new Paths(async () => [], () => false), roll = dice(11);
    paths.add('0_0', [{ ...straight(1, 2, -60, 60, K.PATH, 20), stand: new Float32Array([40, 0.6, 0.3]) }]);
    let talks = 0, phones = 0;
    for (let n = 0; n < 40; n++) {
      const crowd = new Crowd(paths, roll);
      for (let t = 0; t < 2; t += 0.05) crowd.update(0.05, t, 0, 0, 170, 24, 1);
      for (const w of crowd.all) if (w.still) {
        if (!w.talks) { phones++; expect(w.phone).toBe(true); continue; }
        talks++;
        const other = crowd.all.filter((o) => o !== w && o.talks).sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0], d = Math.hypot(other.x - w.x, other.y - w.y);
        expect(d).toBeGreaterThan(0.6); expect(d).toBeLessThan(1.3);
        expect((Math.sin(w.heading) * (other.x - w.x) + Math.cos(w.heading) * (other.y - w.y)) / d).toBeGreaterThan(0.85);
      }
    }
    expect(talks).toBeGreaterThan(10); expect(phones).toBeGreaterThan(5);
  });
  it('wait for the green man and then go over', () => {
    const paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice()), over = straight(2, 3, 40, 56, K.SIGNAL);
    paths.add('0_0', [straight(1, 2, 0, 40, K.PATH), over, straight(3, 4, 56, 96, K.PATH)]);
    let waited = 0, crossed = 0, bad = 0;
    const was = new Map<object, Path>();
    for (let t = 0; t < 200; t += 0.1) {
      crowd.update(0.1, t, 48, 0, 170, 8, 1);
      for (const w of crowd.all) {
        if (w.waiting && w.speed === 0) waited++;
        if (!w.lead && was.has(w) && was.get(w) !== over && w.e === over) { crossed++; if (!mayCross(over, t, w.pace) && signal(t, 3, 0) !== 0) bad++; }
        if (w.e === over) expect(crowd.crossing()).toContain(w); else expect(crowd.crossing()).not.toContain(w);
        was.set(w, w.e);
      }
    }
    expect(waited).toBeGreaterThan(20); expect(crossed).toBeGreaterThan(3); expect(bad).toBe(0);
  });
  it('keep to the footpath', () => {
    const paths = new Paths(async () => [], (k) => k === '1_-6'), crowd = new Crowd(paths, dice());
    paths.add('1_-6', readPaths(bin('walk_1_-6.bin'), 1, -6));
    const all = paths.tiles.get('1_-6')!, seen: number[] = [];
    for (let t = 0; t < 40; t += 0.05) crowd.update(0.05, t, 2290, -8135, 170, 100, 1);
    expect(crowd.all.length).toBeGreaterThan(60);
    for (const w of crowd.all) {
      let best = Infinity;
      for (const e of all) for (let i = 2; i < e.p.length; i += 2) { const ax = e.p[i - 2], ay = e.p[i - 1], dx = e.p[i] - ax, dy = e.p[i + 1] - ay, l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((w.x - ax) * dx + (w.y - ay) * dy) / l)); best = Math.min(best, Math.hypot(w.x - ax - dx * t, w.y - ay - dy * t)); }
      seen.push(best);
    }
    expect(Math.max(...seen)).toBeLessThan(2.6);
    expect(crowd.all.filter((w) => w.speed > 0.5).length).toBeGreaterThan(crowd.all.length * 0.4);
  });
  it('walk through void decks clear of the lifts and columns that the app draws there', () => {
    const data = new URL('../../public/data/', import.meta.url), read = (p: string) => parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL(p, data)))).buffer as ArrayBuffer);
    const index = JSON.parse(readFileSync(new URL('index.json', data), 'utf8')) as { tiles: number[][] };
    let ways = 0, room = Infinity;
    for (const [tx, ty] of [[0, 1], [8, -1]]) {
      const s = read(`tiles/${index.tiles.findIndex((t) => t[0] === tx && t[1] === ty)}.bin`), ox = (tx + 0.5) * 1500, oy = (ty + 0.5) * 1500, things: number[][] = [];
      for (const { i, flat, ends } of polygons(s, 'b', 0.1)) {
        if (!isHDB(styleOf(s, i)) || s.b_base[i] || s.b_ground[i] || s.b_top[i] <= 120) continue;
        const b = boxOf(flat, ends[0]), posts: number[][] = [], { len } = runs(flat, 0, ends[0]);
        for (const [x, y] of coresOf(b, flat, ends[0]).at) things.push([x + ox, y + oy, Math.min(2.6, b.d * 0.42)]);
        for (let j = 0; j < ends[0]; j++) { const k = (j + 1) % ends[0]; columns([flat[j * 2], flat[j * 2 + 1]], [flat[k * 2], flat[k * 2 + 1]], len[j], 6.2, 3.8, posts); }
        for (const [x, y] of posts) things.push([x + ox, y + oy, 0.45]);
      }
      for (const e of readPaths(bin(`walk_${tx}_${ty}.bin`), tx, ty)) {
        if (!e.deck) continue;
        ways++;
        const near = things.filter(([u, v]) => Math.hypot(u - e.p[0], v - e.p[1]) < e.long + 5);
        for (let k = 2; k < e.p.length; k += 2) for (let f = 0; f <= 1; f += 0.05) {
          const x = e.p[k - 2] + (e.p[k] - e.p[k - 2]) * f, y = e.p[k - 1] + (e.p[k + 1] - e.p[k - 1]) * f;
          for (const [u, v, r] of near) room = Math.min(room, Math.hypot(x - u, y - v) - r);
        }
      }
    }
    expect(ways).toBeGreaterThan(10); expect(room).toBeGreaterThan(0);
  });
  it('do not turn round and round in front of a bicycle that leaves them no room', () => {
    const bike = { x: 0, y: 0, heading: 0, speed: 0, w: 0.6, l: 1.75 }, paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice());
    paths.add('0_0', [{ ...straight(1, 2, -40, 40, K.PATH, 25), left: 0.5, right: 0.5 }]);
    const was = new Map<object, { heading: number; turned: number }>();
    let most = 0;
    for (let t = 0; t < 120; t += 0.05) {
      crowd.update(0.05, t, 0, 0, 100, 14, 1, [bike]);
      if (Math.floor(t / 15) !== Math.floor((t - 0.05) / 15)) was.clear();
      for (const w of crowd.all) { const b = was.get(w); if (b) { b.turned += w.heading - b.heading; b.heading = w.heading; most = Math.max(most, Math.abs(b.turned)); } else was.set(w, { heading: w.heading, turned: 0 }); }
    }
    expect(most).toBeLessThan(Math.PI * 2);
  });
  it('walk round a bicycle that stands on the footpath', () => {
    const bike = { x: 0, y: 0.2, heading: Math.PI / 2, speed: 0, w: 0.6, l: 1.75 }, paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice());
    paths.add('0_0', [straight(1, 2, -40, 40, K.PATH, 25)]);
    const side = new Map<object, number>();
    let passed = 0, inside = 0;
    for (let t = 0; t < 120; t += 0.05) {
      crowd.update(0.05, t, 0, 0, 100, 20, 1, [bike]);
      for (const w of crowd.all) {
        if (t > 5 && Math.abs(w.x) < 0.8 && Math.abs(w.y - 0.2) < 0.25) inside++;
        const s = Math.sign(w.x), was = side.get(w);
        if (Math.abs(w.x) > 2) { if (was && was !== s) passed++; side.set(w, s); }
      }
    }
    expect(passed).toBeGreaterThan(20); expect(inside).toBeLessThan(5);
  });
  it('are not driven over at a busy junction, and traffic still flows', () => {
    // Victoria Street and Rochor Road in Bugis
    const x = 2536, y = -6543, net = new Network((p) => p, 1500), paths = new Paths(async () => [], () => false), crowd = new Crowd(paths, dice()), names = JSON.parse(readFileSync(new URL('../../data/nav/index.json', root), 'utf8')).names;
    const flow = new Traffic(net, { ground: () => 0, deck: () => 0 }, [{ name: 'car', length: 4.5, width: 1.8, share: 1, top: 25, least: 6 }], () => Promise.reject(new Error('given below')), dice());
    for (const i of [0, 1, 2]) for (const j of [-6, -5, -4]) {
      const k = `${i}_${j}`;
      net.add(k, i, j, bin(`../../data/nav/${k}.bin`), names); flow.give(k, readLanes(bin(`../traffic/lanes_${k}.bin`))); paths.add(k, readPaths(bin(`walk_${k}.bin`), i, j));
    }
    const hit = new Set<object>();
    let speed = 0, seen = 0, over = 0;
    for (let t = 0; t < 90; t += 0.05) {
      crowd.update(0.05, t, x, y, 170, 160, 1, flow.all.map((v) => ({ x: v.x, y: v.y, heading: v.heading, speed: v.speed, w: 1.8, l: v.length })));
      const out = crowd.crossing();
      flow.update(0.05, t, x, y, 350, 90, out.map((p) => ({ x: p.x, y: p.y, heading: 0, speed: 0, length: 0.6, afoot: true })));
      if (t < 20) continue;
      over += out.length;
      for (const v of flow.all) {
        const s = Math.sin(v.heading), c = Math.cos(v.heading);
        speed += v.speed; seen++;
        // Met by the front half. Somebody may still walk into the side of a car that is passing already
        for (const p of out) { const dx = p.x - v.x, dy = p.y - v.y, f = dx * s + dy * c; if (v.speed > 1 && f > 0 && f < v.length / 2 && Math.abs(dx * c - dy * s) < 0.9) hit.add(p); }
      }
    }
    expect(over / 1400).toBeGreaterThan(5); expect(hit.size).toBe(0); expect(speed / seen).toBeGreaterThan(3);
  }, 30000);
});
