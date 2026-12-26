import type { Sections } from '../../data/schema';
import { surroundings } from '../../travel/sounds';
import { solids } from '../../travel/solids';
import { live, type Weather } from '../live';
import type { City, Open, Spot } from '../types';
import { approach, calls, fade, field, hornbill, hours, loudest, mix, passing, side, type Around, type Loop } from './mix';

/** Kinds of place in the data, as in pipeline/city/sounds.py. */
const HAWKER = 0, CROSSING = 1, SITE = 2, FOUNTAIN = 3, ROOST = 4, PLAY = 5, BALL = 6, COFFEE = 7;
const REACH = 400, PAD = 0.15;
const AREAS: Loop[] = ['road', 'waves', 'lapping', 'cicadas', 'crickets', 'vents', 'crowd'];
const DRY: Weather = { rain: 0, bolt: null };
/** Not every playground is in use: 0 to 1, always the same for one place. */
const quiet = (s: Spot) => (Math.abs(s.x * 0.37 + s.y * 0.71) % 1);
/** Vehicles that are heard one by one at the same time. The others are part of the hum of the road. */
const NEAREST = 4;
/** Sounds with a place of their own: full strength up to `near` metres, silent at `far`. `when` gives the loudness for the darkness of the sky and the rain. */
const SPOTS: Record<string, { kind: number; near: number; far: number; sound?: string; when(night: number, rain: number, s: Spot): number }> = {
  hawker: { kind: HAWKER, near: 28, far: 150, when: (n) => 0.55 - 0.15 * n },
  site: { kind: SITE, near: 60, far: 400, when: (n) => 0.5 * hours(n).day },       // loud work stops by the evening
  fountain: { kind: FOUNTAIN, near: 9, far: 90, when: () => 0.4 },
  roost: { kind: ROOST, near: 45, far: 260, when: (n) => 0.75 * hours(n).dusk ** 2 },
  children: { kind: PLAY, near: 9, far: 110, when: (n, rain, s) => { const t = hours(n); return quiet(s) < 0.35 * t.day + 0.75 * t.dusk + 0.1 * t.night ? 0.42 * (1 - t.night) * (1 - rain) ** 2 : 0; } },
  ball: { kind: BALL, near: 9, far: 120, when: (n, rain, s) => { const t = hours(n); return quiet(s) < 0.3 * t.day + 0.8 * t.dusk + 0.4 * t.night ? 0.4 * (1 - rain) ** 2 : 0; } },
  coffee: { kind: COFFEE, near: 9, far: 80, sound: 'hawker', when: (n) => 0.32 - 0.12 * n },
};
/** Real recordings, each in a file of its own because of their licence. See pipeline/city/recordings.py. */
const RECORDED = ['cicadas', 'koel', 'koel1', 'hornbill', 'hornbill1'];
const TWICE: Record<string, string[]> = { koel: ['koel', 'koel1'], hornbill: ['hornbill', 'hornbill1'], myna: ['myna', 'myna1', 'myna2', 'myna3'], bulbul: ['bulbul', 'bulbul1', 'bulbul2'], oriole: ['oriole', 'oriole1'], sunbird: ['sunbird', 'sunbird1'], drongo: ['drongo', 'drongo1'] };

interface Channel { src: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode }

/** Everything that plays between switching the sound on and switching it off. */
class Stage {
  private channels = new Map<unknown, Channel>();
  private speeds = new Map<unknown, number>(); private bolt = live.weather?.().bolt?.id ?? -1; // a flash from before the sound was on stays silent
  private nextThunder = 0;
  private master: GainNode; private limit: DynamicsCompressorNode;
  private buffers = new Map<string, AudioBuffer>();
  private playing = new Set<AudioScheduledSourceNode>();
  private beeps = 0; private nextJet = 0;
  dead = false; places = false; wet = false;

  constructor(readonly speaker: NonNullable<City['speaker']>) {
    const a = speaker.audio, limit = (this.limit = a.createDynamicsCompressor());
    this.master = a.createGain();
    this.master.gain.value = 0;
    limit.threshold.value = -14; limit.ratio.value = 6;
    this.master.connect(limit).connect(speaker.out);
    this.nextJet = a.currentTime + 15 + Math.random() * 30;
  }
  add(sounds: Sections) {
    const a = this.speaker.audio;
    for (const [name, bytes] of Object.entries(sounds)) {
      // The browser takes the bytes away when it decodes them, so give it a copy
      a.decodeAudioData(new Uint8Array(bytes as Uint8Array).slice().buffer).then((b) => { if (!this.dead) this.buffers.set(name, b); }).catch((e) => console.warn(`Sound ${name}`, e));
    }
  }
  /** Keeps the sound up for a moment. Without the next call, as in a hidden tab or with the layer switched off, it fades by itself. */
  hold() {
    const g = this.master.gain, t = this.speaker.audio.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.8, t, 0.7); g.setTargetAtTime(0, t + 1.5, 0.3);
  }
  /** Sets a running sound. It is only started when first heard, and stopped again when it has faded. */
  loop(name: string, level: number, pan: number, cut = 16000, key: unknown = name, rate = 1) {
    const a = this.speaker.audio, t = a.currentTime;
    let c = this.channels.get(key);
    if (!c) {
      const b = this.buffers.get(name);
      if (level < 0.003 || !b) return;
      const src = a.createBufferSource(), tone = a.createBiquadFilter(), gain = a.createGain(), p = a.createStereoPanner();
      src.buffer = b; src.loop = true; src.loopStart = PAD / 2; src.loopEnd = PAD / 2 + Math.floor(b.duration - 2 * PAD + 0.01); // each lasts whole seconds
      tone.type = 'lowpass'; tone.frequency.value = cut; tone.Q.value = 0.3; gain.gain.value = 0; p.pan.value = pan;
      src.connect(tone).connect(gain).connect(p).connect(this.master);
      src.start(0, PAD / 2 + Math.random() * (b.duration - 2 * PAD));
      this.channels.set(key, (c = { src, tone, gain, pan: p }));
    }
    c.gain.gain.setTargetAtTime(level, t, 0.35); c.pan.pan.setTargetAtTime(pan, t, 0.15); c.tone.frequency.setTargetAtTime(cut, t, 0.4); c.src.playbackRate.setTargetAtTime(rate, t, 0.15);
    if (level < 0.003 && c.gain.gain.value < 0.002) { c.src.stop(); c.pan.disconnect(); this.channels.delete(key); }
  }
  /** The vehicles that are loudest here, each with a sound of its own that comes from where it is and changes pitch as it goes by. */
  traffic(x: number, y: number, facing: number, wet: number) {
    const heard: { id: unknown; side: number; p: NonNullable<ReturnType<typeof passing>> }[] = [], speeds = new Map<unknown, number>();
    for (const m of solids.movers) {
      const p = passing(m, x, y);
      if (!p) continue;
      const way = side(Math.atan2(m.x - x, m.y - y), facing);
      if (m.kind === 'bus') {
        if (m.speed < 0.3 && (this.speeds.get(m.id) ?? 0) >= 0.3) this.once('airbrake', 0.3 * fade(p.distance, 5, 70), way);
        speeds.set(m.id, m.speed);
      }
      if (p.level > 0.012) heard.push({ id: m.id, side: way, p });
    }
    this.speeds = speeds;
    heard.sort((a, b) => b.p.level - a.p.level).length = Math.min(NEAREST, heard.length);
    for (const { id, side, p } of heard) this.loop(p.sound, p.level * (p.sound === 'tyres' ? 1 + 0.5 * wet : 1), side, 1200 + 9000 * fade(p.distance, 8, 95) + 3000 * wet, id, p.rate);
    for (const [key, c] of this.channels) if (typeof key !== 'string' && !heard.some((h) => h.id === key)) { const t = this.speaker.audio.currentTime; c.gain.gain.setTargetAtTime(0, t, 0.35); if (c.gain.gain.value < 0.002) { c.src.stop(); c.pan.disconnect(); this.channels.delete(key); } }
  }
  /** Thunder comes after the flash, by the time that sound needs. Without drawn lightning, a downpour has some far away. */
  thunder(w: Weather) {
    const t = this.speaker.audio.currentTime;
    let far = 0;
    if (w.bolt) { if (w.bolt.id !== this.bolt) { this.bolt = w.bolt.id; far = w.bolt.distance; } }
    else if (w.rain > 0.6 && t > this.nextThunder) { if (this.nextThunder) far = 2500 + Math.random() * 4500; this.nextThunder = t + 15 + Math.random() * 45; }
    if (far) this.once(['thunder', 'thunder1', 'thunder2'][Math.floor(Math.random() * 3)], Math.min(0.95, 1500 / (far + 1200)), Math.random() - 0.5, { cut: Math.max(220, 9000 * Math.exp(-far / 900)), delay: far / 343, rate: 0.85 + Math.random() * 0.25 });
  }
  /** Plays a sound once. */
  once(name: string, level: number, pan: number, o: { cut?: number; rate?: number; sweep?: number; delay?: number } = {}) {
    const b = this.buffers.get(name), a = this.speaker.audio;
    if (!b || a.state !== 'running') return;
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), p = a.createStereoPanner();
    src.buffer = b; src.playbackRate.value = o.rate ?? 1; f.type = 'lowpass'; f.frequency.value = o.cut ?? 16000; f.Q.value = 0.3; g.gain.value = level; p.pan.value = pan;
    if (o.sweep !== undefined) p.pan.linearRampToValueAtTime(o.sweep, a.currentTime + b.duration);
    src.connect(f).connect(g).connect(p).connect(this.master);
    this.keep(src, p); src.start(a.currentTime + (o.delay ?? 0));
  }
  private keep(s: AudioScheduledSourceNode, last: AudioNode) { this.playing.add(s); s.onended = () => { this.playing.delete(s); last.disconnect(); }; }

  /** The green man: quick beeps for ten seconds of every ninety, at a time that differs from crossing to crossing. */
  crossing(s: Spot | undefined, level: number, pan: number, time: number) {
    const a = this.speaker.audio;
    if (!s || level < 0.004 || a.currentTime < this.beeps || a.state !== 'running') return;
    const at = (time + Math.abs(s.x * 7 + s.y * 13)) % 90;
    if (at > 10) return;
    const o = a.createOscillator(), g = a.createGain(), p = a.createStereoPanner(), t = a.currentTime + 0.03;
    o.type = 'triangle'; o.frequency.value = 1000; p.pan.value = pan; g.gain.value = 0;
    o.connect(g).connect(p).connect(this.master);
    for (let i = 0; i < 4; i++) { const q = t + i * 0.25; g.gain.setValueAtTime(0, q); g.gain.linearRampToValueAtTime(level, q + 0.006); g.gain.setValueAtTime(level, q + 0.07); g.gain.linearRampToValueAtTime(0, q + 0.085); }
    this.keep(o, p); o.start(t); o.stop(t + 1); this.beeps = a.currentTime + 0.995;
  }
  /** Planes on approach or take-off, when someone is near the end of a runway or beside it. */
  jet(x: number, y: number, facing: number, runways: Int32Array, night: number) {
    const t = this.speaker.audio.currentTime;
    if (t < this.nextJet) return;
    let best: ReturnType<typeof approach> = null, busy = false;
    for (let i = 0; i < runways.length; i += 4) { const p = approach(x, y, runways.subarray(i, i + 4)); if (p && (!best || p.distance < best.distance)) { best = p; busy = runways[i] > 17500; } }
    // Changi, in the east, has a plane every minute or two. The military and small airfields are far quieter
    this.nextJet = t + (best ? (busy ? 70 + Math.random() * 80 : 300 + Math.random() * 500) * (1 + night) : 5);
    if (!best || (!busy && night > 0.6)) return;
    const level = Math.min(0.9, 260 / best.distance), way = side(best.track, facing), from = Math.random() < 0.5 ? way : -way;
    if (level > 0.08) this.once('jet', level, from * 0.8, { sweep: -from * 0.8, cut: 1200 + 9000 * level });
  }
  stop() {
    this.dead = true;
    const a = this.speaker.audio;
    this.master.gain.cancelScheduledValues(a.currentTime); this.master.gain.setTargetAtTime(0, a.currentTime, 0.08);
    setTimeout(() => { for (const c of this.channels.values()) c.src.stop(); for (const s of this.playing) s.stop(); this.master.disconnect(); this.limit.disconnect(); }, 500);
  }
}

/** Sounds of the surroundings while travelling. It draws nothing and follows the sound button of the trip. */
const open: Open = (city) => {
  const near = new Map<string, Spot[]>(), files = new Map<string, Promise<Sections>>();
  let stage: Stage | null = null, at: ReturnType<typeof field> | null = null, runways: Int32Array = new Int32Array(), hornbills: Int32Array = new Int32Array(), next = 0, last = 0, time = 0;
  /** Nothing is fetched before it is needed: people who only look at the map download no sound at all. */
  const file = (name: string) => {
    let p = files.get(name);
    if (!p) { files.set(name, (p = city.load(name))); p.catch(() => setTimeout(() => files.delete(name), 10000)); }
    return p;
  };
  const start = (sp: NonNullable<City['speaker']>) => {
    const s = (stage = new Stage(sp));
    last = sp.audio.currentTime;
    file('map.bin').then((m) => { at = field(m); runways = m.runways as Int32Array; hornbills = m.hornbills as Int32Array; surroundings.on = true; }, () => {});
    for (const f of ['loops.bin', 'calls.bin', 'traffic.bin', ...RECORDED.map((n) => `${n}.bin`)]) file(f).then((b) => { if (!s.dead) s.add(b); }, () => {});
  };

  const update = (s: Stage, at: ReturnType<typeof field>, dt: number) => {
    const x = city.eye.x, y = -city.eye.z, face = city.facing, here = at(x, y), night = city.night, weather = live.weather?.() ?? DRY, deep = city.covered, rain = deep ? 0 : weather.rain, level = mix(here, night, rain), e = Math.sin(face), n = Math.cos(face);
    // What lies 60 m to the right and to the left decides which ear hears more of it
    const right = at(x + n * 60, y - e * 60), left = at(x - n * 60, y + e * 60);
    const pan = (k: keyof Around) => (0.7 * (right[k] - left[k])) / (right[k] + left[k] + 0.05);
    const from: Record<Loop, keyof Around> = { road: 'traffic', waves: 'sea', lapping: 'water', cicadas: 'forest', crickets: 'garden', vents: 'shops', crowd: 'shops', rain: 'garden' };
    // In a tunnel or an indoor interchange only the traffic is left
    for (const k of AREAS) s.loop(k, deep && k !== 'road' ? 0 : level[k], pan(from[k]) * (k === 'road' ? 2 : 1), k === 'road' ? 500 + 9000 * here.traffic ** 3 : k === 'waves' ? 900 + 9000 * here.sea : undefined);

    if ((rain > 0 || weather.bolt) && !s.wet) { s.wet = true; file('weather.bin').then((b) => { if (!s.dead) s.add(b); }, () => { s.wet = false; }); }
    s.loop('rain', level.rain, 0, 2500 + 11000 * rain);
    if (!deep) s.thunder(weather);
    s.traffic(x, y, face, rain);

    const closest = new Map<number, { s: Spot; d: number }>();
    for (const list of near.values()) for (const p of list) { const d = Math.hypot(p.x - x, p.y - y); if (d < REACH && d < (closest.get(p.kind)?.d ?? Infinity)) closest.set(p.kind, { s: p, d }); }
    // The train that is loudest here. Those in tunnels and at platforms are not heard
    const train = live.trains ? loudest(live.trains(), x, y) : null;
    if (!s.places && (train || [HAWKER, SITE, FOUNTAIN, ROOST, PLAY, BALL, COFFEE].some((k) => closest.has(k)))) { s.places = true; file('places.bin').then((b) => { if (!s.dead) s.add(b); }, () => { s.places = false; }); }
    for (const [name, o] of Object.entries(SPOTS)) {
      const c = closest.get(o.kind), l = c ? o.when(night, rain, c.s) * fade(c.d, o.near, o.far) : 0;
      // Close by, a hawker centre is all around you
      s.loop(o.sound ?? name, l, c ? side(Math.atan2(c.s.x - x, c.s.y - y), face) * Math.min(1, c.d / o.near) : 0, 700 + 12000 * (c ? fade(c.d, o.near, o.far) : 0), name);
    }
    s.loop('train', train ? 0.6 * train.level : 0, train ? side(Math.atan2(train.x - x, train.y - y), face) : 0, 900 + 9000 * (train?.level ?? 0));
    const c = closest.get(CROSSING);
    // LTA switches these off from 9 pm to 7 am
    s.crossing(c?.s, c && night < 0.9 ? 0.09 * fade(c.d, 12, 90) : 0, c ? side(Math.atan2(c.s.x - x, c.s.y - y), face) : 0, time);

    for (const [name, perMinute] of Object.entries(calls(here, night, hornbill(hornbills, x, y), rain))) {
      if (deep) break;
      if (Math.random() > (perMinute / 60) * dt) continue;
      const d = 12 + 70 * Math.random() ** 1.4, k = TWICE[name] ?? [name];
      s.once(k[Math.floor(Math.random() * k.length)], Math.min(0.42, 6.5 / d) * (name === 'koel' ? 1.3 : 1), side(Math.random() * Math.PI * 2, face), { cut: 14000 - 130 * d, rate: 0.95 + Math.random() * 0.1 });
    }
    s.jet(x, y, face, runways, night);
  };

  return {
    rings: [REACH],
    // Nothing to draw: only remember what is near
    block(spots) {
      near.set(`${Math.floor(spots[0].x / 500)}_${Math.floor(spots[0].y / 500)}`, spots);
      for (const [k, l] of near) if (Math.hypot(l[0].x - city.eye.x, l[0].y + city.eye.z) > 2500) near.delete(k);
      return null;
    },
    tick(_dt, now) {
      time = now;
      const sp = city.speaker;
      if (stage && stage.speaker !== sp) { stage.stop(); stage = null; surroundings.on = false; }
      if (!sp) return;
      if (!stage) start(sp);
      const t = sp.audio.currentTime;
      if (!stage || !at || (t < next && t >= last)) return;
      const dt = Math.min(1, t - last);
      last = t; next = t + 0.12;
      stage.hold();
      update(stage, at, dt);
    },
  };
};
export default open;
