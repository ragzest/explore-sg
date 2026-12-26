import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { Index } from '../data/schema';
import { toLatLon } from '../data/svy21';
import type { Engine } from '../engine/Engine';
import type { Hit } from '../search';
import { MODES } from '../travel/modes';
import type { TravelMode, TravelState } from '../travel/types';
import { VEHICLES } from '../travel/vehicles';
import { Icon } from '../ui/icons';
import { SearchBar } from '../ui/SearchBar';
import { TurnSign, VehicleArt } from './art';
import type { Navigator } from './client';
import type { Craft, Journey } from './planner';
import { arrival, far, minutes, next, timeAt, words } from './words';
import './nav.css';

export interface Place { name: string; x: number; y: number }
/** The planner is open, perhaps with a destination. `garage` only changes the vehicle. */
export type Plan = { to: Place | null; garage?: boolean };
type Way = { car?: Journey | null; bicycle?: Journey | null };
interface Drive { craft: Craft; to: Place; journey: Journey; began: number }

const HERE: Place = { name: 'Where you are', x: NaN, y: NaN };
const CRAFTS: [Craft, string][] = [['car', 'Car'], ['bicycle', 'Bicycle']];
/** Stations where a journey begins when nothing says where the user is. */
const STARTS = ['Orchard', 'Marina Bay', 'Ang Mo Kio', 'Tampines', 'Jurong East', 'Woodlands', 'Punggol', 'Changi Airport'];
const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const heading = (p: ArrayLike<number>) => { let i = 2; while (i < p.length - 2 && Math.hypot(p[i] - p[0], p[i + 1] - p[1]) < 5) i += 2; return Math.atan2(p[i] - p[0], p[i + 1] - p[1]); };

/** Does a route set off the way the vehicle points? It can't turn on the spot, so it would never take up another. */
const fits = (j: Journey | null, h: number) => !!j && Math.cos(heading(j.route.points) - h) > 0.6;

/** Metres in the scene of a position on the globe, by closing in on it. */
export function fromLatLon(lat: number, lon: number, origin: readonly number[]): { x: number; y: number } {
  let x = 0, y = 0;
  for (let i = 0; i < 6; i++) { const [a, b] = toLatLon(x + origin[0], y + origin[1]); y += (lat - a) * 110574; x += (lon - b) * 111290; }
  return { x, y };
}

export interface NavigateProps {
  engine: Engine; index: Index; nav: Navigator; find(q: string): Promise<Hit[] | null>; warm(): void;
  state: TravelState | null; plan: Plan | null; setPlan(p: Plan | null): void;
  /** Starts a mode, at a place when one is given. */ start(m: TravelMode, at?: { x: number; y: number; heading: number }): Promise<void>;
}

/** Everything on the screen for journeys: choosing where to go and in what, and the directions on the way. */
export function Navigate(p: NavigateProps) {
  const { engine, nav, state, plan, setPlan } = p, t = engine.travel, riding = !!state?.mode;
  const [drive, setDrive] = useState<Drive | null>(null), now = useRef<Drive | null>(null), moving = useRef(false);
  now.current = drive;

  const set = useCallback((d: Drive | null) => {
    now.current = d; setDrive(d);
    engine.way.lay(d ? d.journey.route : null, t.mode?.body);
    if (d) t.follow(d.journey.route);
  }, [engine, t]);

  /** Sets off: starts the vehicle where the route begins, and gives it the route once it stands on the road. */
  const go = async (craft: Craft, to: Place, journey: Journey) => {
    const m = MODES.find((m) => m.id === craft)!, r = journey.route.points;
    const landing = !t.active;
    moving.current = true;
    try {
      if (!t.active) await p.start(m, { x: r[0], y: r[1], heading: heading(r) });
      else if (t.mode?.id !== craft) await p.start(m);
      if (t.mode?.id !== craft) return false;
      // From where it really stands. It may be on a road beside the planned start, and face the longer way round
      const from = async () => {
        const at = { ...t.pose };
        if (Math.hypot(at.x - r[0], at.y - r[1]) < 1 && Math.abs(Math.sin((at.heading - heading(r)) / 2)) < 0.12) return journey;
        let on = await nav.plan(craft, at, to);
        if (landing && !fits(on, at.heading)) on = null;
        if (!landing || (on && on.seconds < journey.seconds * 1.15 + 20)) return on;
        // Nobody has set off yet, so it may turn
        t.turn();
        const back = await nav.plan(craft, { ...t.pose }, to);
        if (fits(back, t.pose.heading) && (!on || back!.seconds < on.seconds)) return back;
        t.turn();
        return on;
      };
      let j = await from();
      // Or on a path that leads nowhere: a little further along the way
      for (let i = 2, s = 0, want = 20; landing && !j && want < 90 && i < r.length - 2; i += 2) {
        s += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]);
        if (s < want) continue;
        want += 30;
        const x = r[i], y = r[i + 1];
        await t.jumpTo(m, { x, y, heading: Math.atan2(r[i + 2] - x, r[i + 3] - y) });
        j = await from();
      }
      if (!j || t.mode?.id !== craft) return false;
      set({ craft, to, journey: j, began: Date.now() });
      if (landing) {
        // The vehicle waits until the camera has come down to it
        t.pause(true);
        const { route } = j, c = engine.camera.position, till = performance.now() + 9000;
        const id = setInterval(() => {
          const q = t.trip();
          if (q?.route === route && performance.now() < till && Math.hypot(c.x - t.pose.x, c.z + t.pose.y) > 30) return;
          clearInterval(id);
          if (q?.route === route) t.pause(false);
        }, 200);
      }
      setPlan(null);
      return true;
    } finally { moving.current = false; }
  };

  // Watches the journey: a new route after a wrong turn or a change of vehicle, and the end when the user leaves it
  useEffect(() => {
    if (!drive) return;
    let after = 0;
    const id = setInterval(() => {
      const d = now.current, q = t.trip();
      if (!d || moving.current) return;
      const swapped = t.mode && t.mode.id !== d.craft && (t.mode.id === 'car' || t.mode.id === 'bicycle') ? (t.mode.id as Craft) : null;
      if (!swapped && q?.route !== d.journey.route) { if (!state?.loading) set(null); return; }
      if ((!swapped && !q!.off) || performance.now() < after) return;
      after = performance.now() + 4000; moving.current = true;
      const at = t.pose, craft = swapped ?? d.craft;
      void nav.plan(craft, { x: at.x, y: at.y, heading: at.heading }, d.to).then(async (j) => {
        if (!fits(j, at.heading) && t.auto && Math.abs(t.pose.speed) < 0.5 && now.current === d && t.mode?.id === craft) {
          // Only the other way leads on from here
          t.turn();
          const { x, y, heading } = t.pose, back = await nav.plan(craft, { x, y, heading }, d.to);
          if (fits(back, heading)) j = back; else if (j) t.turn();
        }
        if (j && now.current === d && t.mode?.id === craft) { set({ ...d, craft, journey: j }); t.say(swapped ? `New route by ${craft}` : 'New route from here'); }
      }).catch(() => {}).finally(() => { moving.current = false; });
    }, 250);
    return () => clearInterval(id);
  }, [drive, nav, set, state?.loading, t]);

  return (<>
    {plan && <Planner {...p} riding={riding} plan={plan} go={go} drive={drive} />}
    {riding && drive && !state?.paused && <Directions engine={engine} drive={drive} held={!!state?.route?.paused} change={() => setPlan({ to: null })} end={() => { t.follow(null); set(null); }} />}
    {riding && !drive && !plan && !state?.paused && (
      <div className="panel whereto" role="group" aria-label="Exploring freely">
        <button onClick={(e) => { e.currentTarget.blur(); setPlan({ to: null }); }}><Icon name="search" size={18} />Where to?</button>
        {(state?.mode === 'car' || state?.mode === 'bicycle') && <button onClick={(e) => { e.currentTarget.blur(); setPlan({ to: null, garage: true }); }}><Icon name={state.mode} size={20} />{VEHICLES.find((v) => v.id === state.vehicle)?.name ?? 'Vehicle'}</button>}
      </div>
    )}
    {plan?.to && !riding && <Pin engine={engine} at={plan.to} name={plan.to.name} />}
    {riding && drive && <Pin engine={engine} at={drive.to} name={drive.to.name} reach={900} />}
  </>);
}

// ------------------------------------------------------------ planning
function Planner({ engine, index, nav, find, warm, state, plan, setPlan, start, riding, go, drive }: NavigateProps & { plan: Plan; riding: boolean; drive: Drive | null; go(c: Craft, to: Place, j: Journey): Promise<boolean> }) {
  const t = engine.travel, { to } = plan, [from, setFrom] = useState<Place | null>(riding ? HERE : null);
  const [craft, setCraft] = useState<Craft>(state?.mode === 'bicycle' ? 'bicycle' : 'car'), [ways, setWays] = useState<Way>({}), [trouble, setTrouble] = useState(''), [busy, setBusy] = useState(false), [steps, setSteps] = useState(false), [self, setSelf] = useState(!t.auto);
  const [picked, setPicked] = useState(() => { const of = (c: Craft) => { const v = t.chosen(c)!; return { id: v.vehicle.id, colour: v.colour }; }; return { car: of('car'), bicycle: of('bicycle') }; });
  const begin = useMemo((): Place => {
    if (from) return from;
    // A place some way off makes a journey. Never the destination itself
    const s = index.stations.filter((s) => s.open && STARTS.includes(s.name)), d = to ?? { x: 0, y: 0 };
    const best = s.sort((a, b) => Math.abs(gap(a, d) - 7000) - Math.abs(gap(b, d) - 7000))[0];
    return { name: best.name, x: best.x, y: best.y };
  }, [from, to, index]);
  const here = begin === HERE;

  useEffect(() => { if (riding) setFrom(HERE); }, [riding]);
  // Both ways of going, the chosen one first
  const first = useRef(craft);
  first.current = craft;
  useEffect(() => {
    setWays({}); setTrouble('');
    if (!to || plan.garage) return;
    let old = false;
    const pose = t.pose, a = here ? { x: pose.x, y: pose.y } : begin;
    for (const c of first.current === 'car' ? (['car', 'bicycle'] as const) : (['bicycle', 'car'] as const)) {
      void nav.plan(c, here && t.mode?.id === c ? { ...a, heading: pose.heading } : a, to).then((j) => { if (!old) setWays((w) => ({ ...w, [c]: j })); }, () => { if (!old) setTrouble('The road map did not load. Check your connection and try again.'); });
    }
    return () => { old = true; };
  }, [to, begin, here, nav, t, plan.garage]);

  const journey = ways[craft];
  // The way on the map, with all of it in view beside the panel
  useEffect(() => {
    if (riding || !journey) return;
    engine.way.preview(journey.route);
    const p = journey.route.points; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    const wide = innerWidth > 720, w = innerWidth - (wide ? 420 : 0), h = innerHeight - (wide ? 60 : innerHeight * 0.55), k = 2 * Math.tan((16 * Math.PI) / 180) / innerHeight;
    const dist = Math.max(900, ((x1 - x0) / w / k) * 1.25, ((y1 - y0) / h / k) * 1.3), m = dist * k;
    engine.flyTo({ x: (x0 + x1) / 2 - (wide ? 205 * m : 0), y: (y0 + y1) / 2 - (wide ? 0 : innerHeight * 0.26 * m), dist, polar: 0.32, azimuth: 0 });
    return () => engine.way.preview(null);
  }, [engine, journey, riding]);

  const near = useMemo(() => {
    const at = riding ? t.pose : null, all = [...index.landmarks.map((l) => ({ kind: 'k', label: l.name, x: l.x, y: l.y, score: 0 })), ...index.stations.filter((s) => s.open).map((s) => ({ kind: 'm', label: s.name, x: s.x, y: s.y, score: 0 }))];
    if (!at) return all.filter((h) => h.kind === 'k').slice(0, 7);
    return all.map((h) => ({ ...h, score: gap(h, at) })).filter((h) => h.score > 250).sort((a, b) => a.score - b.score).slice(0, 7).map((h) => ({ ...h, note: far(h.score) }));
  }, [index, riding, t]);
  const origins = useMemo(() => {
    const v = engine.view, list: Hit[] = [];
    if ('geolocation' in navigator) list.push({ kind: 'me', label: 'My location', note: 'Asks your browser', x: 0, y: 0, score: 0 });
    if (v.dist < 6000 && !riding) list.push({ kind: 'mid', label: 'Middle of the map', note: '', x: v.x, y: v.y, score: 0 });
    return [...list, ...index.stations.filter((s) => s.open && STARTS.includes(s.name)).map((s) => ({ kind: 'm', label: s.name, x: s.x, y: s.y, score: 0 }))];
  }, [engine, index, riding]);
  const origin = (h: Hit) => {
    if (h.kind !== 'me') { setFrom({ name: h.label, x: h.x, y: h.y }); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const at = fromLatLon(coords.latitude, coords.longitude, index.origin);
      if (Math.abs(at.x) > 32000 || Math.abs(at.y) > 22000) setTrouble('You are outside Singapore just now, so choose a place to start from.');
      else setFrom({ name: 'My location', ...at });
    }, () => setTrouble('Your browser did not share where you are. Choose a place to start from.'), { timeout: 9000 });
  };
  const choice = picked[craft], choose = (id: string, colour: string) => { setPicked({ ...picked, [craft]: { id, colour } }); if (plan.garage) t.choose(id, colour); };
  const set = async () => {
    if (!journey || !to || busy) return;
    setBusy(true); setTrouble('');
    t.choose(choice.id, choice.colour); t.auto = !self;
    const ok = await go(craft, to, journey).catch(() => false);
    if (!ok) { setBusy(false); setTrouble('The journey could not start here. Try another place to start from.'); }
  };
  const chosen = VEHICLES.find((v) => v.id === choice.id)!, tabs = !plan.garage && to;
  return (
    <section className={`panel planner ${to || plan.garage ? '' : 'asking'}`} aria-label={plan.garage ? 'Choose your vehicle' : 'Plan a journey'} onKeyDown={(e) => { if (e.key === 'Escape') setPlan(null); }}>
      <header><h2>{plan.garage ? 'Choose your ride' : 'Where to?'}</h2><button className="bare" aria-label="Close" onClick={() => setPlan(null)}><Icon name="close" size={18} /></button></header>
      {!plan.garage && (
        <div className="ends">
          {here ? <p className="fixed"><i className="dot" />Where you are</p> : <SearchBar icon="route" label="Start" hint="Start from" value={begin.name} find={find} onOpen={warm} onPick={origin} ideas={origins} />}
          <SearchBar label="Destination" hint="Address, postal code, block or place" value={to?.name ?? ''} find={find} onOpen={warm} onPick={(h) => setPlan({ to: { name: h.label, x: h.x, y: h.y } })} ideas={near} focus={!to} />
          {!here && to && <button className="bare swap" aria-label="Swap start and destination" title="Swap" onClick={() => { setFrom(to); setPlan({ to: begin }); }}><Icon name="swap" size={18} /></button>}
        </div>
      )}
      {tabs && (
        <div className="crafts" role="radiogroup" aria-label="Travel by">
          {CRAFTS.map(([c, name]) => { const j = ways[c]; return (
            <button key={c} role="radio" aria-checked={craft === c} onClick={() => setCraft(c)}><Icon name={c} size={24} /><span><b>{j ? minutes(j.seconds) : j === null ? 'No way' : trouble ? '–' : '…'}</b><small>{j ? far(j.length) : name}</small></span></button>
          ); })}
        </div>
      )}
      {tabs && journey && (
        <p className="about-way">{[journey.expressway > 0.15 && 'Mostly by expressway', craft === 'bicycle' && journey.paths > 0.2 && `${Math.min(100, Math.round(journey.paths * 100))}% on paths away from cars`, `${journey.turns.filter((q) => q.kind !== 'start' && q.kind !== 'on' && q.kind !== 'arrive').length} turns`, `there by ${arrival(journey.seconds)}`].filter(Boolean).join(', ')}.{' '}
          <button aria-expanded={steps} onClick={() => setSteps(!steps)}>{steps ? 'Hide directions' : 'Show directions'}</button></p>
      )}
      {tabs && journey === null && <p className="about-way">There is no way by {craft} between these places. Try the other vehicle, or a place nearby.</p>}
      {tabs && steps && journey && <ol className="steps">{journey.turns.map((q, i) => <li key={i}><TurnSign kind={q.kind} size={20} /><span>{words(q)}</span><small>{far(q.at)}</small></li>)}</ol>}
      {(tabs || plan.garage) && (<>
        <div className="garage" role="radiogroup" aria-label="Vehicle">
          {VEHICLES.filter((v) => v.mode === craft).map((v) => { const on = v.id === choice.id; return (
            <button key={v.id} role="radio" aria-checked={on} ref={(b) => { if (on && b && !b.dataset.seen) { b.dataset.seen = '1'; b.scrollIntoView({ block: 'nearest', inline: 'center' }); } }} onClick={() => choose(v.id, v.colours[0])}><VehicleArt id={v.id} colour={on ? choice.colour : v.colours[0]} /><b>{v.name}</b><small>{v.kind}</small></button>
          ); })}
        </div>
        <div className="paint" role="radiogroup" aria-label="Colour"><span>Colour</span>{chosen.colours.map((c, i) => <button key={c} role="radio" aria-checked={choice.colour === c} aria-label={`Colour ${i + 1}`} style={{ background: c }} onClick={() => choose(chosen.id, c)} />)}</div>
      </>)}
      {trouble && <p className="trouble" role="alert">{trouble}</p>}
      {tabs && (
        <footer>
          <label className="switch"><span>I want to {craft === 'car' ? 'drive' : 'ride'} it myself</span><input type="checkbox" checked={self} onChange={(e) => setSelf(e.target.checked)} /></label>
          <button className="primary" disabled={!journey || busy} onClick={() => void set()}>{busy ? 'Setting off…' : drive ? 'Go there instead' : 'Start'}</button>
          {riding && <button className="skip" onClick={() => { const m = MODES.find((m) => m.id === state!.mode)!; setPlan(null); void t.jumpTo(m, { x: to!.x, y: to!.y, heading: t.pose.heading }); }}>Skip the journey and appear there</button>}
        </footer>
      )}
      {plan.garage && <footer><button className="primary" onClick={() => { if (!riding) void start(MODES.find((m) => m.id === craft)!); setPlan(null); }}>Done</button></footer>}
    </section>
  );
}

// ------------------------------------------------------------ on the way
function Directions({ engine, drive, held, change, end }: { engine: Engine; drive: Drive; held: boolean; change(): void; end(): void }) {
  const t = engine.travel, { journey } = drive, [q, setQ] = useState(() => t.trip());
  useEffect(() => { const id = setInterval(() => setQ(t.trip()), 200); return () => clearInterval(id); }, [t]);
  if (!q || q.route !== journey.route) return null;
  if (q.arrived) return (
    <section className="panel directions arrived" role="status">
      <TurnSign kind="arrive" /><div><strong>You’re at {drive.to.name}</strong><span>{far(journey.length)} by {drive.craft}{Date.now() - drive.began > 30000 ? `, in ${minutes((Date.now() - drive.began) / 1000)}` : ''}</span></div>
      <footer><button onClick={end}>Explore here</button><button onClick={change}>Go somewhere else</button></footer>
    </section>
  );
  const { turn, left, after } = next(journey.turns, q.s), seconds = Math.max(0, journey.seconds - timeAt(journey.turns, journey.length, journey.seconds, q.s));
  return (
    <section className="panel directions" aria-label="Directions">
      <TurnSign kind={turn.kind} size={42} />
      <div><strong>{left < 12 ? 'Now' : far(left)}</strong><span aria-live="polite">{words(turn)}</span>{after && <small>Then {words(after).replace(/^./, (c) => c.toLowerCase())}</small>}</div>
      <footer>
        <p><b>{minutes(seconds)}</b><span>{far(q.left)}</span><span>there by {arrival(seconds)}</span></p>
        <button className="bare" aria-label={held ? 'Continue the journey' : 'Pause the journey'} title={held ? 'Continue (P)' : 'Pause (P)'} onClick={(e) => { e.currentTarget.blur(); t.pause(); }}><Icon name={held ? 'play' : 'pause'} size={18} /></button>
        <button className="bare" aria-label="Change destination" title="Change destination" onClick={(e) => { e.currentTarget.blur(); change(); }}><Icon name="search" size={18} /></button>
        <button className="bare" aria-label="End the journey" title="End the journey" onClick={(e) => { e.currentTarget.blur(); end(); }}><Icon name="close" size={18} /></button>
      </footer>
    </section>
  );
}

/** A flag over the destination, in front of everything. `reach` hides it until the camera is that near, in metres. */
function Pin({ engine, at, name, reach = Infinity }: { engine: Engine; at: Place; name: string; reach?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const v = new THREE.Vector3(), c = engine.camera;
    const draw = () => {
      id = requestAnimationFrame(draw);
      const e = ref.current;
      if (!e) return;
      const d = Math.hypot(c.position.x - at.x, c.position.z + at.y);
      v.set(at.x, engine.way.height(at.x, at.y) + (d < 1500 ? 9 : 0), -at.y).project(c);
      const on = d < reach && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      e.style.visibility = on ? 'visible' : 'hidden';
      if (on) e.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)`;
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [engine, at, reach]);
  return <div className="flag" ref={ref} aria-hidden><span>{name}</span></div>;
}
