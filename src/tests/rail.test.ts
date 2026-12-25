import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildTrack, detail, section } from '../city/rail/track';
import { timetable } from '../city/rail/trains';
import { parseContainer } from '../data/container';

const bin = (f: string) => parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL(`../../public/city/rail/${f}`, import.meta.url)))).buffer as ArrayBuffer);

describe('rail', () => {
  it('runs trains smoothly from stop to stop', () => {
    const plan = timetable([0, 120, 2100, 3000], { top: 21, pull: 0.9, wait: 30 });
    let last = 0;
    for (let t = 0; t <= plan.total; t += 0.5) {
      const s = plan.where(t);
      expect(s).toBeGreaterThanOrEqual(last - 1e-6);
      expect(s - last).toBeLessThan(21 * 0.5 + 0.01);
      last = s;
    }
    expect(plan.where(0)).toBe(0); expect(plan.where(29)).toBe(0); expect(plan.where(plan.total)).toBeCloseTo(3000);
  });
  it('has no viaduct where the line is in a tunnel', () => {
    const s = bin('track.bin');
    // Dhoby Ghaut, Orchard, Newton, Braddell, Raffles Place, Tiong Bahru
    for (const [x, y] of [[1737, -6927], [480, -6180], [1000, -5500], [1540, -3040], [3150, -8620], [-960, -7920]]) {
      let near = Infinity;
      for (let i = 0; i < s.q_lift.length; i++) near = Math.min(near, Math.hypot(s.q_xy[i * 2] / 10 - x, s.q_xy[i * 2 + 1] / 10 - y));
      expect(near).toBeGreaterThan(300);
    }
  });
  it('colours the map line by where it runs', () => {
    const s = parseContainer(new Uint8Array(gunzipSync(readFileSync(new URL('../../public/data/rail.bin', import.meta.url)))).buffer as ArrayBuffer);
    const near = (x: number, y: number) => {
      let best = Infinity, up = -1, c = 0;
      s.r_n.forEach((n, i) => { for (let k = 0; k < n; k++, c++) { const d = Math.hypot(s.r_xy[c * 2] - x, s.r_xy[c * 2 + 1] - y); if (s.r_line[i] < 9 && d < best) { best = d; up = s.r_up[i]; } } });
      return up;
    };
    for (const [x, y] of [[1737, -6927], [1540, -3040], [3150, -8620]]) expect(near(x, y)).toBe(0); // Dhoby Ghaut, Braddell, Raffles Place
    for (const [x, y] of [[1803, 1122], [5519, -4808], [187, 7686]]) expect(near(x, y)).toBe(1); // Ang Mo Kio, Aljunied, Yishun
  });
  it('keeps trains on grades that trains can climb', () => {
    const s = bin('routes.bin');
    let from = 0;
    expect([...s.s_n].reduce((a, b) => a + b, 0)).toBe(s.s_lift.length);
    for (const n of s.s_n) {
      for (let i = from + 1; i < from + n; i++) {
        const d = Math.hypot(s.s_xy[i * 2] - s.s_xy[i * 2 - 2], s.s_xy[i * 2 + 1] - s.s_xy[i * 2 - 1]) / 10;
        // Metres above the ground, so a hill under the track adds to it
        if (d > 5 && s.s_lift[i] > 0) expect(Math.abs(s.s_lift[i] - s.s_lift[i - 1]) / 100 / d).toBeLessThan(0.25);
      }
      from += n;
    }
  });
  it('closes the deck between two tracks and gives it a wall at each open side', () => {
    const top = (s: ReturnType<typeof section>) => Math.max(...s.flatMap((f) => [f[1], f[3]]));
    expect(top(section(2.9, 2.2, 10, 1 | 4))).toBeGreaterThan(0.9);
    expect(top(section(2.2, 2.2, 10, 4))).toBeLessThan(0);
  });
  it('draws less than two thirds of the track that is far away', () => {
    let near = 0, far = 0;
    for (const m of buildTrack(bin('track.bin'), new THREE.MeshBasicMaterial()).children as THREE.Mesh[]) {
      const g = m.geometry, all = g.index!.count;
      detail(m, true); near += g.drawRange.count; expect(g.drawRange.start + g.drawRange.count).toBe(all);
      detail(m, false); far += g.drawRange.count; expect(g.drawRange.start).toBe(0); expect(g.drawRange.count).toBeLessThanOrEqual(all);
    }
    expect(far / near).toBeLessThan(0.66);
  });
});
