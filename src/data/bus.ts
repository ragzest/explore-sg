import type { Sections } from './schema';

/** Written by pipeline/bus.py: bus.json holds the names, bus.bin the roads driven. */
export interface BusFile {
  updated: string;
  /** code, name, road, east, north, then the road beside it: east, north, heading, half width */
  stops: [string, string, string, number, number, number, number, number, number][];
  roads: string[];
  /** service, direction, kind, operator, first bus, last bus, km */
  trips: [string, number, string, string, string, string, number][];
}
export interface BusStop { id: number; code: string; name: string; road: string; x: number; y: number;
  /** Middle of the road beside the stop, the way buses face there (radians clockwise from north), and half the road's width. */
  bay: { x: number; y: number; heading: number; half: number } }
/** Written by pipeline/busdecks.py: services that run single deckers only, as reported and as guessed. */
export interface BusDecks { reported: string[]; likely: string[] }
/** Written by pipeline/berths.py, by stop code: the middle of a waiting bus, its heading and the depth of the platform on its left. */
export type BusBerths = Record<string, [x: number, y: number, heading: number, deep: number][]>;
export interface BusTrip { id: number; no: string; way: number; kind: string; /** The kind of bus we show for it. */ decks: 1 | 2; operator: string; first: string; last: string; km: number; from: string; to: string; stops: number[] }
/** A trip as one line: scene metres (x east, y north), road width at each point, and metres along at which each stop lies. */
export interface BusPath { xy: Float64Array; width: Float32Array; at: number[]; /** Storeys above the ground at each point. */ level: Uint8Array; /** Street names from each point on. */ names: [number, string][]; /** Metres to the left of the line where the bus's lane is, and how far along. NaN where it is not known. */ lane?: { at: number[]; left: number[] } }

/** Metres between two values in lanes.bin, as in pipeline/buslanes.py */
const LANE_STEP = 8;
/** From the middle of its lane to the kerb, for a bus at a stop. */
const BESIDE = 1.2;
const SCALE = 0.25; // metres per stored unit, as in pipeline/bus.py

export class BusNetwork {
  readonly updated: string;
  readonly stops: BusStop[];
  readonly trips: BusTrip[];
  private first: number[] = [0];   // where each trip starts in trip_stops
  private leg: { at: number }[] = [];
  private laneAt: number[] = [];

  /** Berths of the interchanges inside a building. */
  berths: BusBerths = {};

  constructor(private file: BusFile, private s: Sections, private lanes?: Sections, decks: BusDecks = { reported: [], likely: [] }) {
    const single = new Set([...decks.reported, ...decks.likely]);
    this.updated = file.updated;
    this.stops = file.stops.map(([code, name, road, x, y, bx, by, heading, half], id) => ({ id, code, name, road, x, y, bay: { x: bx, y: by, heading, half } }));
    this.trips = file.trips.map(([no, way, kind, operator, first, last, km], id) => {
      const n = s.trip_n[id], a = this.first[id], stops = Array.from(s.trip_stops.subarray(a, a + n));
      this.first.push(a + n);
      return { id, no, way, kind, decks: single.has(no) ? 1 : 2, operator, first, last, km, stops, from: this.stops[stops[0]].name, to: this.stops[stops[n - 1]].name };
    });
    if (lanes) for (let i = 0, at = 0; i < lanes.o_n.length; at += lanes.o_n[i++]) this.laneAt.push(at);
    for (let i = 0, at = 0; i < s.leg_n.length; i++) { this.leg.push({ at }); at += s.leg_n[i]; }
    // The kerb is past the side of a bus in its lane, so shelters and those who wait stand clear of it
    if (lanes) for (const t of this.trips) for (let k = 1; k < t.stops.length; k++) {
      const l = s.trip_legs[this.first[t.id] - t.id + k - 1], o = lanes.o_off[this.laneAt[l] + lanes.o_n[l] - 1], { bay } = this.stops[t.stops[k]];
      if (o) bay.half = Math.max(bay.half, (o - 128) / 10 + BESIDE);
    }
  }

  /** The road from the first stop to the last. */
  path(id: number): BusPath {
    const { s, lanes } = this, lane = lanes && { at: [] as number[], left: [] as number[] }, xy: number[] = [], width: number[] = [], level: number[] = [], at = [0], names: [number, string][] = [], legs = this.first[id] - id;
    let d = 0;
    for (let k = 0; k < s.trip_n[id] - 1; k++) {
      const l = s.trip_legs[legs + k], p = this.leg[l].at;
      if (lanes && lane) for (let i = 0; i < lanes.o_n[l]; i++) { const o = lanes.o_off[this.laneAt[l] + i]; lane.at.push(d + i * LANE_STEP); lane.left.push(o ? (o - 128) / 10 : NaN); }
      let x = s.leg_start[l * 2], y = s.leg_start[l * 2 + 1];
      for (let i = 0; i < s.leg_n[l]; i++) {
        // Steps are stored one fewer than points, so each earlier leg shifts them by one
        if (i) { const q = (p - l + i - 1) * 2; x += s.leg_step[q]; y += s.leg_step[q + 1]; }
        const X = x * SCALE, Y = y * SCALE, n = xy.length;
        const gap = n ? Math.hypot(X - xy[n - 2], Y - xy[n - 1]) : 1;
        if (gap < 0.3) continue;
        if (n) d += gap;
        const road = this.file.roads[s.leg_road[p + i]];
        if (road && road !== names[names.length - 1]?.[1]) names.push([n / 2, road]);
        xy.push(X, Y); width.push(s.leg_width[p + i] / 10); level.push(s.leg_level[p + i]);
      }
      at.push(d);
    }
    return { xy: Float64Array.from(xy), width: Float32Array.from(width), at, level: Uint8Array.from(level), names, lane };
  }

  /** Trips that call within `reach` metres, nearest first, with the stop to board at. */
  near(x: number, y: number, reach: number) {
    const gap = this.stops.map((p) => Math.hypot(p.x - x, p.y - y)), out: { trip: BusTrip; stop: number; gap: number }[] = [];
    for (const trip of this.trips) {
      let best = -1;
      for (let i = 0; i < trip.stops.length - 1; i++) if (gap[trip.stops[i]] < reach && (best < 0 || gap[trip.stops[i]] < gap[trip.stops[best]])) best = i;
      if (best >= 0) out.push({ trip, stop: best, gap: gap[trip.stops[best]] });
    }
    return out.sort((a, b) => a.gap - b.gap || compareServices(a.trip.no, b.trip.no));
  }

  /** Services whose number starts with the text, or that call at a stop with this name or code. */
  find(text: string, most = 40): BusTrip[] {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const byNo = this.trips.filter((t) => t.no.toLowerCase().startsWith(q)).sort((a, b) => compareServices(a.no, b.no) || a.way - b.way);
    if (byNo.length || q.length < 3) return byNo.slice(0, most);
    const hit = new Set(this.stops.filter((s) => s.code === q || s.name.toLowerCase().includes(q) || s.road.toLowerCase().includes(q)).map((s) => s.id));
    return this.trips.filter((t) => t.stops.some((s) => hit.has(s))).slice(0, most);
  }
}

export const compareServices = (a: string, b: string) => (parseInt(a) || 9999) - (parseInt(b) || 9999) || a.localeCompare(b);
