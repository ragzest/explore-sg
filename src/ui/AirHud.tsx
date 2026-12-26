import { useEffect, useRef, useState } from 'react';
import type { Engine } from '../engine/Engine';
import { LEVELS } from '../travel/flight/pilot';
import { SIGHTS } from '../travel/flight/sights';
import { keep, kept } from '../travel/flight/kept';
import type { TravelState } from '../travel/types';
import { VEHICLES } from '../travel/vehicles';

const metres = (m: number) => (m < 100 ? Math.round(m) : Math.round(m / 5) * 5);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The directions across the top, with the names of what lies that way. */
function Compass({ engine }: { engine: Engine }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0, next = 0, near: { name: string; x: number; y: number }[] = [], look = 0;
    const draw = (now: number) => {
      id = requestAnimationFrame(draw);
      const o = ref.current;
      if (now < next || !o) return;
      next = now + 33;
      const t = engine.travel, k = Math.min(devicePixelRatio, 2), W = o.clientWidth, H = 58, c = o.getContext('2d')!, p = t.pose, a = p.heading, span = 1.15;
      if (!W) return;
      if (o.width !== Math.round(W * k)) { o.width = Math.round(W * k); o.height = H * k; }
      if (now > look) { look = now + 1000; near = t.flight?.sights ? SIGHTS.map((s) => ({ name: s.name, x: s.x, y: s.y, d: Math.hypot(s.x - p.x, s.y - p.y) })).filter((s) => s.d < 7000 && s.d > 250).sort((q, r) => q.d - r.d).slice(0, 9) : []; }
      c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.fillStyle = '#fff'; c.shadowColor = 'rgb(10 25 35 / .7)'; c.shadowBlur = 5;
      const at = (h: number) => W / 2 + (wrap(h - a) / span) * W, fade = (x: number) => Math.max(0, Math.min(1, Math.min(x, W - x) / 60));
      for (let i = 0; i < 72; i++) {
        const h = (i * Math.PI) / 36, off = Math.abs(wrap(h - a)); if (off > span / 2) continue;
        const x = at(h), big = i % 9 === 0; c.globalAlpha = fade(x) * (big ? 1 : 0.6);
        if (big) { c.font = `700 ${i % 18 ? 13 : 16}px "Bricolage Grotesque Variable", sans-serif`; c.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i / 9], x, 17); } else c.fillRect(x - 0.75, i % 2 ? 9 : 6, 1.5, i % 2 ? 5 : 9);
      }
      // Names must not lie on each other, so the nearest goes first
      c.font = '600 12.5px "Bricolage Grotesque Variable", sans-serif'; const taken: [number, number][] = [];
      for (const s of near) {
        const h = Math.atan2(s.x - p.x, s.y - p.y); if (Math.abs(wrap(h - a)) > span / 2) continue;
        const x = at(h), w = c.measureText(s.name).width / 2 + 9; if (taken.some(([l, r]) => x - w < r && x + w > l)) continue;
        taken.push([x - w, x + w]); c.globalAlpha = fade(x); c.beginPath(); c.moveTo(x, 25); c.lineTo(x + 4, 31); c.lineTo(x - 4, 31); c.fill(); c.fillText(s.name, x, 45);
      }
      c.globalAlpha = 1; c.fillStyle = '#ffd23c'; c.beginPath(); c.moveTo(W / 2, 25); c.lineTo(W / 2 - 5, 0); c.lineTo(W / 2 + 5, 0); c.fill();
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [engine]);
  return <canvas ref={ref} className="compass" aria-hidden />;
}

/** One thumb on a touch screen: slides up to 46 pixels from where it was put down. */
function Stick({ label, engine, side, marks }: { label: string; engine: Engine; side: 'left' | 'right'; marks: [string, string, string, string] }) {
  const [at, setAt] = useState<[number, number]>([0, 0]), from = useRef<[number, number] | null>(null), R = 46;
  const put = (x: number, y: number) => { setAt([x, y]); engine.travel.stick(side, x / R, -y / R); };
  const end = () => { from.current = null; put(0, 0); };
  return (
    <div className="stick" role="group" aria-label={label} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const b = e.currentTarget.getBoundingClientRect(); from.current = [b.left + b.width / 2, b.top + b.height / 2]; }}
      onPointerMove={(e) => { if (!from.current) return; const x = e.clientX - from.current[0], y = e.clientY - from.current[1], l = Math.max(1, Math.hypot(x, y) / R); put(x / l, y / l); }}
      onPointerUp={end} onPointerCancel={end}>
      {marks.map((m, i) => <small key={m} className={`way${i}`}>{m}</small>)}
      <i style={{ transform: `translate(${at[0]}px, ${at[1]}px)` }} />
    </div>
  );
}

const KEYS: [string[], string][] = [
  [['W', 'S'], 'forward, back'], [['A', 'D'], 'turn left, right'], [['Space'], 'climb'], [['Shift'], 'descend, and land'], [['Q', 'E'], 'slide left, right'], [['drag'], 'look around, or go round the helicopter'], [['scroll'], 'closer or further'],
  [['C'], 'next camera'], [['R'], 'level off at sightseeing height'], [['T'], 'turn round'], [['G'], 'sightseeing flights'], [['P'], 'hover on a sightseeing flight'], [['F'], 'take a photo'],
];
/** Everything there is to press, for whoever asks. */
export function AirGuide({ close }: { close(): void }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  return (
    <section className="panel pop trips guide" aria-label="How to fly">
      <h3>How to fly</h3>
      {coarse ? <p>Left thumb: forward, back and turning. Right thumb: up, down and sideways. Drag anywhere else to look around, and let go of both to hover.</p>
        : <dl>{KEYS.map(([k, what]) => <div key={what}><dt>{k.map((x) => <kbd key={x} className="key">{x}</kbd>)}</dt><dd>{what}</dd></div>)}</dl>}
      <p>Let go and it hovers where it is. It climbs over tall buildings by itself, so there is nothing to crash into.</p>
      <button className="primary" onClick={close}>Got it</button>
    </section>
  );
}

/** Which helicopter, and its colour. */
export function Hangar({ engine, state }: { engine: Engine; state: TravelState }) {
  const list = VEHICLES.filter((v) => v.mode === 'helicopter'), now = engine.travel.chosen('helicopter')!, pick = (id: string, colour: string) => { engine.travel.choose(id, colour); keep({ id, colour }); };
  return (
    <section className="panel pop trips hangar" aria-label="Choose your helicopter">
      <h3>Helicopter</h3>
      <div className="scroll">{list.map((v) => <button key={v.id} aria-current={state.vehicle === v.id} onClick={() => pick(v.id, v.id === now.vehicle.id ? now.colour : v.colours[0])}><span>{v.name}<small>{v.kind}</small></span><small>{Math.round(v.body.maxSpeed * 3.6)} km/h<br />{Math.round(v.body.length)} m long</small></button>)}</div>
      <div className="paint" role="radiogroup" aria-label="Colour"><span>Colour</span>{now.vehicle.colours.map((c, i) => <button key={c} role="radio" aria-checked={now.colour === c} aria-label={`Colour ${i + 1}`} style={{ background: c }} onClick={() => pick(now.vehicle.id, c)} />)}</div>
    </section>
  );
}
/** Brings back the helicopter of the last visit. */
export function recall(engine: Engine) { const k = kept(); if (k && VEHICLES.some((v) => v.id === k.id && v.mode === 'helicopter' && v.colours.includes(k.colour))) engine.travel.choose(k.id, k.colour); }

/** Instruments and captions of a flight. `coarse` is a touch screen. */
export function AirHud({ engine, state, coarse, captions = true }: { engine: Engine; state: TravelState; coarse: boolean; captions?: boolean }) {
  const a = state.air!, t = engine.travel, kmh = Math.round(state.speed * 3.6), going = a.climb > 0.6 ? 'up' : a.climb < -0.6 ? 'down' : '';
  const level = LEVELS.reduce((best, l) => (Math.abs(Math.log(l.above / Math.max(20, a.above))) < Math.abs(Math.log(best.above / Math.max(20, a.above))) ? l : best), LEVELS[0]);
  const far = a.hold - a.altitude, way = !a.landed && !state.route && Math.abs(far) > 60 && a.climb * far > 0 && Math.abs(a.climb) > 4 ? `${far > 0 ? 'Climbing' : 'Descending'} to ${metres(a.above + far)} m, ${Math.max(5, Math.round(far / a.climb / 5) * 5)} seconds` : '';
  return (<>
    <Compass engine={engine} />
    <div className="dials">
      <div><b>{kmh}</b><span>km/h</span></div>
      <div className={going}><b>{metres(a.above)}</b><span>m above ground</span></div>
      <small>{a.landed ? (a.rotor > 0.9 ? 'Landed' : a.rotor > 0.05 ? 'Landed, rotor slowing' : 'Landed, engine off') : way || `${metres(a.altitude)} m above the sea${(state.distance ?? 0) > 100 ? `, ${((state.distance ?? 0) / 1000).toFixed(1)} km flown` : ''}`}</small>
    </div>
    {!state.route && <div className="panel heights" role="group" aria-label="Height">{[...LEVELS].reverse().map((l) => <button key={l.name} aria-pressed={level === l && !a.landed} title={`About ${l.above} m above the ground`} onClick={(e) => { e.currentTarget.blur(); t.flight?.level(l.above); }}>{l.name}<small>{l.above} m</small></button>)}</div>}
    {captions && state.sight && <aside className="sight" aria-live="polite" key={state.sight.id}><strong>{state.sight.name}</strong><p>{state.sight.note}</p></aside>}
    {coarse && <div className="sticks"><Stick engine={engine} side="left" label="Forward, back and turn" marks={['go', 'turn', 'back', '']} /><Stick engine={engine} side="right" label="Up, down and sideways" marks={['up', 'slide', 'down', '']} /></div>}
  </>);
}
