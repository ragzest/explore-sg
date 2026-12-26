import { useCallback, useEffect, useRef, useState } from 'react';
import type { Engine } from '../engine/Engine';
import { clock } from '../engine/hours';
import { MODES } from '../travel/modes';
import { VIEWS, type Route, type TravelMode, type TravelState, type View } from '../travel/types';
import { AirGuide, AirHud, Hangar } from './AirHud';
import { Icon } from './icons';

/** Ways to travel. On the map they start a trip; during one they change craft on the spot. */
export function TravelSwitch({ current, busy, start }: { current: string; busy: boolean; start(m: TravelMode): void }) {
  return (
    <nav className="panel ways" aria-label="Travel through Singapore" aria-busy={busy}>
      {MODES.map((m, i) => <button key={m.id} aria-pressed={current === m.id} aria-label={m.name} title={current ? `${m.name} (${i + 1})` : m.name} onClick={(e) => { e.currentTarget.blur(); start(m); }}><Icon name={m.icon} size={22} /><span>{m.name}</span></button>)}
    </nav>
  );
}

const min = (m: number, speed: number) => { const s = m / speed; return s < 90 ? 'about a minute' : `about ${Math.round(s / 60)} min`; };
const len = (p: ArrayLike<number>) => { let d = 0; for (let i = 2; i < p.length; i += 2) d += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return d; };
const far = (m: number) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

function MiniMap({ engine, night }: { engine: Engine; night: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0, next = 0;
    const draw = (now: number) => {
      id = requestAnimationFrame(draw);
      if (now < next || !ref.current) return;
      next = now + 66;
      const t = engine.travel;
      t.where.draw(ref.current, 124, t.pose, t.flight ? Math.min(1500, 700 + t.flight.air.above) : t.mode && t.mode.body.maxSpeed > 12 ? 300 : 210, night);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [engine, night]);
  return <canvas ref={ref} className="mini-map" aria-hidden />;
}

const Key = ({ k }: { k: string }) => <kbd className="key">{k}</kbd>;

export interface HudProps {
  state: TravelState; engine: Engine; hour: number; setHour(h: number): void; start(m: TravelMode): void; leave(): void;
  /** Extra items for the pause menu, such as the style switch. */
  children?: React.ReactNode;
}

export function TravelHud({ state, engine, hour, setHour, start, leave, children }: HudProps) {
  const t = engine.travel, mode = MODES.find((m) => m.id === state.mode), [open, setOpen] = useState(false), [views, setViews] = useState(false), [routes, setRoutes] = useState<Route[] | null>(null), [help, setHelp] = useState(0), [craft, setCraft] = useState(false), [guide, setGuide] = useState(false);
  const coarse = matchMedia('(pointer: coarse)').matches, night = hour < 6 || hour > 19.6;
  useEffect(() => { setOpen(false); setRoutes(null); setCraft(false); setGuide(false); }, [state.mode]);
  const only = (which: 'open' | 'views' | 'craft' | 'guide' | '') => { setOpen(which === 'open'); setViews(which === 'views'); setCraft(which === 'craft'); setGuide(which === 'guide'); };
  useEffect(() => { if (open && !routes && mode) t.routes(mode).then(setRoutes).catch(() => setRoutes([])); }, [open, routes, mode, t]);
  // Hints: first how to move, then what else there is
  useEffect(() => { setHelp(0); const a = setTimeout(() => setHelp(1), 9000), b = setTimeout(() => setHelp(2), 20000); return () => { clearTimeout(a); clearTimeout(b); }; }, [state.mode]);
  // On the move the buttons step aside. They are back as soon as the mouse moves, a button has the focus, or the craft stops
  const moving = state.speed > 1 && !state.paused && !open && !views && !craft && !guide && !coarse;
  useEffect(() => {
    const root = document.documentElement;
    if (!moving) return;
    let id = 0;
    const show = () => { delete root.dataset.quiet; clearTimeout(id); id = window.setTimeout(() => { root.dataset.quiet = ''; }, 3000); };
    show();
    addEventListener('pointermove', show); addEventListener('pointerdown', show);
    return () => { clearTimeout(id); delete root.dataset.quiet; removeEventListener('pointermove', show); removeEventListener('pointerdown', show); };
  }, [moving]);
  const photo = useCallback(async () => {
    const b = await engine.photo();
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `explore-sg-${(state.name ?? 'singapore').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jpg`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    t.say('Photo saved');
  }, [engine, state.name, t]);
  useEffect(() => {
    t.onAction = (a) => {
      if (a === 'map') leave();
      else if (a === 'photo') void photo();
      else if (a === 'routes') { if (mode?.routes) setOpen((o) => !o); }
      else if (a.startsWith('mode')) { const m = MODES[+a.slice(4) - 1]; if (m) start(m); }
    };
  }, [t, leave, photo, start, mode]);
  if (!mode) return null;
  const look = mode.cameras ?? LOOK;
  const r = state.route, kmh = Math.round(state.speed * 3.6), over = state.limit && state.mode === 'car' && state.speed > state.limit * 1.08;
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); t.pad(k, true); },
    onPointerUp: () => t.pad(k, false), onPointerCancel: () => t.pad(k, false), onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const message = state.warning ?? (state.note || (r ? (r.waiting ? `At ${r.next}` : r.next ? `Next: ${r.next}${r.nextIn !== undefined ? `, ${far(r.nextIn)}` : ''}` : r.progress > 0.999 ? 'You have arrived' : '') : ''));
  const tool = (icon: string, label: string, key: string, act: () => void, on?: boolean) => <button className="tool" aria-label={label} aria-pressed={on} title={`${label} (${key})`} onClick={(e) => { e.currentTarget.blur(); act(); }}><Icon name={icon} /></button>;
  if (state.paused) return <PauseMenu {...{ state, engine, mode, hour, setHour, leave, photo, children }} routes={mode.routes ? () => { t.setMenu(false); setOpen(true); } : undefined} />;
  return (
    <div className="ride">
      <div className="place">
        <MiniMap engine={engine} night={night} />
        <div>
          <strong>{state.name ?? (state.air ? state.area : undefined) ?? mode.name}</strong>
          <span>{[state.cross && `at ${state.cross}`, state.air ? '' : state.area].filter(Boolean).join(', ')}</span>
          {r && <span className="on-route">{r.name}<i className="bar"><i style={{ width: `${r.progress * 100}%` }} /></i></span>}
        </div>
      </div>
      {open && (
        <section className="panel pop trips" aria-label="Guided routes">
          <h3>{mode.flight ? 'Sightseeing flights' : `${mode.name} routes`}</h3>
          <div className="scroll">
            {routes?.map((q) => <button key={q.id} aria-current={r?.id === q.id} onClick={() => { t.follow(q); only(''); }}><span>{q.name}<small>{q.note}</small></span><small>{(len(q.points) / 1000).toFixed(1)} km<br />{min(len(q.points), q.speed)}</small></button>)}
            {!routes && <p>Loading routes…</p>}
            {routes?.length === 0 && <p>No routes for this yet. Explore freely instead.</p>}
          </div>
        </section>
      )}
      {views && (
        <section className="panel pop trips" aria-label="Camera">
          <h3>Camera</h3>
          <div className="scroll">{VIEWS.map((v) => <button key={v} aria-current={state.view === v} onClick={() => { t.setView(v); setViews(false); }}><span>{look[v][0]}<small>{look[v][1]}</small></span></button>)}</div>
        </section>
      )}
      {craft && <Hangar engine={engine} state={state} />}
      {guide && <AirGuide close={() => setGuide(false)} />}
      {message && <p className={`panel say ${state.warning ? 'warn' : ''}`} role="status">{message}</p>}
      <div className="panel tools" role="group" aria-label={`${mode.name} controls`}>
        {mode.routes && (r && !mode.fixed ? <button className="text" title="Leave the route" aria-label="Explore freely" onClick={() => t.follow(null)}><Icon name="close" />Explore freely</button> : <button className="text" aria-expanded={open} title="Guided routes (G)" onClick={() => only(open ? '' : 'open')}><Icon name="route" />{mode.flight ? 'Tours' : 'Routes'}</button>)}
        {mode.flight && <button className="tool" aria-label="Helicopter and colour" title="Helicopter and colour" aria-expanded={craft} onClick={() => only(craft ? '' : 'craft')}><Icon name="helicopter" /></button>}
        {r && tool(r.paused ? 'play' : 'pause', r.paused ? 'Continue the route' : 'Wait here', 'P', () => t.pause())}
        <button className="tool" aria-label="Camera" title="Camera (C)" aria-expanded={views} onClick={() => only(views ? '' : 'views')}><Icon name="eye" /></button>
        {tool(state.sound ? 'sound' : 'mute', state.sound ? 'Turn sound off' : 'Turn sound on', 'N', () => t.setSound(!state.sound))}
        {mode.flight && <button className="tool" aria-label="How to fly" title="How to fly" aria-expanded={guide} onClick={() => only(guide ? '' : 'guide')}><Icon name="info" /></button>}
        {tool('menu', 'Menu', 'Esc', () => t.setMenu(true))}
      </div>
      {state.air ? <AirHud engine={engine} state={state} coarse={coarse} /> : <div className={`speed ${over ? 'over' : ''}`}><b>{kmh}</b> km/h{state.limit ? <small>{state.limitGuess ? 'typical limit' : 'limit'} {Math.round(state.limit * 3.6)}</small> : null}{state.distance ? <small className="far">{(state.distance / 1000).toFixed(1)} km so far</small> : null}</div>}
      {!coarse && help < 2 && (
        <p className="keys-hint">{mode.flight
          ? help === 0 ? <><Key k="W" /><Key k="S" /> forward, back <Key k="A" /><Key k="D" /> turn <Key k="Space" /> up <Key k="Shift" /> down</> : <><Key k="C" /> camera <Key k="G" /> tours <Key k="Q" /><Key k="E" /> slide <Key k="drag" /> look</>
          : help === 0 && mode.fixed
          ? <><Key k="drag" /> look around <Key k="C" /> camera <Key k="P" /> wait here <Key k="G" /> other lines</>
          : help === 0
          ? <><Key k="W" /> go <Key k="A" /><Key k="D" /> steer <Key k="S" /> brake <Key k="drag" /> look around</>
          : <><Key k="C" /> camera {mode.sound && <><Key k="B" /> {mode.horn ?? 'horn'} </>}{!mode.fixed && <><Key k="T" /> turn round </>}<Key k="Esc" /> menu</>}</p>
      )}
      {coarse && !mode.fixed && !mode.flight && (
        <div className="pads">
          <div><button className="panel" aria-label="Steer left" {...hold('left')}><Icon name="left" size={26} /></button><button className="panel" aria-label="Steer right" {...hold('right')}><Icon name="right" size={26} /></button></div>
          <div><button className="panel" aria-label="Brake" {...hold('down')}><Icon name="down" size={26} /></button><button className="panel" aria-label="Go" {...hold('up')}><Icon name="up" size={26} /></button></div>
        </div>
      )}
    </div>
  );
}

/** What the weather can be, and how hard it rains. */
const RAIN: [string, number][] = [['Dry', 0], ['Rain', 0.45], ['Thunderstorm', 1]];
const LOOK: Record<View, [string, string]> = {
  third: ['From behind', 'Follows close behind you'], first: ['From the seat', 'Through your own eyes'],
  high: ['From above', 'High up, to see the way ahead'], free: ['Free', 'Drag to turn it, scroll for distance. It stays there'],
};

function PauseMenu({ state, engine, mode, hour, setHour, leave, photo, routes, children }: Pick<HudProps, 'state' | 'engine' | 'hour' | 'setHour' | 'leave' | 'children'> & { mode: TravelMode; photo(): void; routes?: () => void }) {
  const [rain, setRain] = useState(engine.rain);
  const t = engine.travel, go = useRef<HTMLButtonElement>(null), back = (f?: () => void) => () => { t.setMenu(false); f?.(); };
  useEffect(() => { go.current?.focus({ preventScroll: true }); }, []);
  const verb = ({ bicycle: 'Ride on', scooter: 'Ride on', car: 'Drive on', bus: 'Ride on', boat: 'Sail on', cablecar: 'Ride on', helicopter: 'Fly on' } as Record<string, string>)[mode.id] ?? 'Carry on';
  const items: [string, string, () => void][] = [
    ['Back to the map', 'M', leave],
    ...(routes ? [[mode.flight ? 'Sightseeing flights' : 'Guided routes', 'G', routes] as [string, string, () => void]] : []),
    [`Camera: ${(mode.cameras ?? LOOK)[state.view][0].toLowerCase()}`, 'C', () => t.setView(VIEWS[(VIEWS.indexOf(state.view) + 1) % VIEWS.length])],
    ['Take a photo', 'F', back(photo)],
    ...(state.route ? [] : [[mode.flight ? 'To sightseeing height' : mode.id === 'boat' ? 'Back to open water' : 'Back on the road', 'R', back(() => t.reset())] as [string, string, () => void]]),
    ...(t.flight ? [[t.flight.sights ? 'Hide the names of places' : 'Name places on the way', '', () => { t.flight!.sights = !t.flight!.sights; t.push(true); }] as [string, string, () => void]] : []),
    [state.sound ? 'Sound off' : 'Sound on', 'N', () => t.setSound(!state.sound)],
  ];
  const keys: [string[], string][] = [
    ...(mode.flight ? [[['W', 'S'], 'forward, back'], [['A', 'D'], 'turn'], [['Q', 'E'], 'slide sideways'], [['Space'], 'climb'], [['Shift'], 'descend, and land']] as [string[], string][] : mode.fixed ? [[['P'], 'wait here'], [['G'], 'other lines']] as [string[], string][] : [[['W', '↑'], 'go'], [['A', 'D', '←', '→'], 'steer'], [['S', 'Space'], 'brake, then back up']] as [string[], string][]), ...(mode.body.sprint ? [[['Shift'], 'go faster, or past a red light'] as [string[], string]] : mode.id === 'car' ? [[['Shift'], 'go past a red light'] as [string[], string]] : []),
    [['drag'], 'look around'], [['scroll'], 'closer or further'], ...(mode.sound && !mode.flight ? [[['B'], mode.horn ?? 'horn'] as [string[], string]] : []), ...(mode.fixed ? [] : [[['T'], 'turn round'] as [string[], string]]), [MODES.map((_, i) => String(i + 1)), MODES.map((m) => m.name.toLowerCase()).join(', ')],
  ];
  return (
    <div className="pause" role="dialog" aria-modal="true" aria-label="Paused">
      <div className="pause-in">
        <section>
          <h2>Taking a breather.</h2>
          <p className="at">{[state.name, state.area].filter(Boolean).join(', ')}</p>
          <p className="on"><button ref={go} className="primary" onClick={back()}>{verb}</button><span>Esc</span></p>
          <ul>{items.map(([name, key, act]) => <li key={name}><button onClick={act}>{name}<span>{key}</span></button></li>)}</ul>
          <button className="quiet" onClick={() => { leave(); dispatchEvent(new Event('explore-sg:title')); }}>Title screen</button>
        </section>
        <section>
          <label className="hours"><span><b>Time of day</b>{clock(hour)}</span>
            <input type="range" min={0} max={23.9} step={0.1} value={hour} aria-valuetext={clock(hour)} onChange={(e) => setHour(+e.target.value)} /></label>
          <div className="looks" role="radiogroup" aria-label="Weather"><b>Weather</b>
            {RAIN.map(([name, how]) => <button key={name} role="radio" aria-checked={rain === how} onClick={() => { setRain(how); engine.setRain(how); }}>{name}</button>)}
          </div>
          {children}
          <dl className="controls">{keys.map(([k, what]) => <div key={what}><dt>{k.map((x) => <Key key={x} k={x} />)}</dt><dd>{what}</dd></div>)}</dl>
        </section>
      </div>
    </div>
  );
}
