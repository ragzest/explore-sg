import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BusNetwork } from '../data/bus';
import { parseContainer } from '../data/container';
import { tripRoute } from '../travel/busroute';
import { bus } from '../travel/modes/bus';
import { Path } from '../travel/path';
import { HALL, RAMP, TUNNEL, Tunnels } from '../travel/tunnels';

const read = (p: string) => { const raw = gunzipSync(readFileSync(p)); return parseContainer(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer); };
const net = new BusNetwork(JSON.parse(readFileSync('public/bus/bus.json', 'utf8')), read('public/bus/bus.bin'), read('public/bus/lanes.bin')), map = new Tunnels(read('public/city/tunnels/roads.bin'));
const path = (no: string, way: number) => new Path(tripRoute(net, net.trips.find((t) => t.no === no && t.way === way)!, map), bus.body);
const seen = (p: Path) => { const out = new Set<number>(); for (let s = 0; s < p.length; s += 2) out.add(p.below(s).cover); return out; };

describe('tunnels', () => {
  it('takes no bus down or up faster than a road could', () => {
    const steep: string[] = [];
    for (const t of net.trips) {
      const p = new Path(tripRoute(net, t, map), bus.body);
      for (let s = 10, was = p.below(0).down; s < p.length; s += 10) { const { down } = p.below(s); if (Math.abs(down - was) > 1.6) steep.push(`${t.no}/${t.way} at ${s} m: ${was} to ${down}`); was = down; }
    }
    expect(steep).toEqual([]);
  });
  it('starts Woodlands services below the street and Bedok services in a hall', () => {
    expect(path('169B', 1).below(0)).toMatchObject({ cover: TUNNEL });
    expect(path('169B', 1).below(0).down).toBeGreaterThan(6);
    expect(path('14', 1).below(0)).toMatchObject({ down: 0, cover: HALL });
  });
  it('leaves a road alone that crosses above a tunnel', () => {
    // Service 10 on Telok Blangah Road, above the ramps at HarbourFront
    const p = path('10', 1);
    for (let s = 23700; s < 23850; s += 2) expect(p.below(s).down).toBeLessThan(0.3);
  });
  it('goes down a ramp first', () => {
    const p = path('157', 1), all = seen(p);
    expect(all.has(RAMP) && all.has(TUNNEL)).toBe(true);
    for (let s = 2, was = p.below(0); s < p.length; s += 2) { const now = p.below(s); if (now.cover === TUNNEL && was.cover === 255) expect(now.down).toBeLessThan(1); was = now; }
  });
});
