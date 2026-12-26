import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Index } from './data/schema';
import { entering, get, heading, outdated, recover, renew } from './data/version';
import { Engine, HOME, type Layer, type Status, type View } from './engine/Engine';
import { sunHeight } from './engine/hours';
import type { DataKind, Mode, Time } from './engine/palette';
import { Landing, skyNow, type Way } from './landing/Landing';
import { Logo } from './landing/Logo';
import { PLACES } from './landing/places';
import { Navigator } from './nav/client';
import { Navigate, type Plan } from './nav/Navigate';
import { KIND_NAMES, type Hit } from './search';
import { Finder } from './search/client';
import { Card, spot, type Selection } from './ui/Card';
import { Icon } from './ui/icons';
import { About, DataLegend, LayersPanel, PlacesPanel } from './ui/Panels';
import { ModeSwitch, type Experience } from './ui/ModeSwitch';
import { SearchBar } from './ui/SearchBar';
import { BusPanel } from './ui/BusPanel';
import { TravelHud, TravelSwitch } from './ui/TravelBar';
import { MODES as WAYS } from './travel/modes';
import { recall } from './ui/AirHud';
import type { TravelMode, TravelState } from './travel/types';

const MODES: [Mode, string][] = [['mini', 'Miniature'], ['real', 'Realistic'], ['data', 'Data']];
const TIMES: [Time, string, string][] = [['day', 'sun', 'Day'], ['dusk', 'dusk', 'Dusk'], ['night', 'moon', 'Night']];
const START: Record<Layer, boolean> = { hdb: true, buildings: true, roads: true, green: true, water: true, mrt: true, schools: true, malls: true, landmarks: true, areas: false, labels: true, traffic: true };
const HOURS: Record<Time, number> = { day: 14.5, dusk: 18.4, night: 21 };
const DATA = `${import.meta.env.BASE_URL}${__DATA__}/`;

/** Loaded when somebody opens it, so that Explore and the map carry none of it. A page from before an update no longer finds it. */
const GameMode = lazy(() => import('./game').catch((e) => { heading('game'); if (!recover()) throw e; return new Promise<never>(() => {}); }));

/** A shared view goes straight to the map; everyone else gets the title screen. */
const OPENING = !location.hash && !new URLSearchParams(location.search).has('still');

/** Writes where a ride is into the address, so that it can be shared and a new page starts there. */
const remember = (e: Engine | null) => {
  const t = e?.travel;
  if (!t?.active || e!.guest) return; // the game keeps its own place
  const { x, y, heading } = t.pose, next = `#go=${t.mode!.id},${x.toFixed(0)},${y.toFixed(0)},${heading.toFixed(2)}`;
  if (location.hash !== next) history.replaceState(null, '', next);
};

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null), engine = useRef<Engine | null>(null);
  const [index, setIndex] = useState<Index | null>(null), [ready, setReady] = useState(false), [error, setError] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null), finder = useRef<Finder | null>(null), planner = useRef<Navigator | null>(null);
  const [mode, setMode] = useState<Mode>('mini'), [time, setTime] = useState<Time>('day'), [hour, setHour] = useState(HOURS.day), [kind, setKind] = useState<DataKind>('year');
  const [layers, setLayers] = useState(START), [hidden, setHidden] = useState<string[]>([]), [pop, setPop] = useState<'' | 'layers' | 'places'>(''), [about, setAbout] = useState(false);
  const [sel, setSel] = useState<Selection | null>(null), [status, setStatus] = useState<Status | null>(null), [hint, setHint] = useState(true);
  const [landing, setLanding] = useState(OPENING), [sky, setSky] = useState<Time>(skyNow), picked = useRef(false), asked = useRef(0);
  const [trip, setTrip] = useState<TravelState | null>(null), tripRef = useRef<TravelState | null>(null);
  tripRef.current = trip;
  // Game Mode is a guest. While it is open the map's own controls are away, and afterwards everything is as it was
  const [game, setGame] = useState(false), gameRef = useRef(false), before = useRef<{ view: Required<View>; ride?: TravelMode; at?: { x: number; y: number; heading: number } } | null>(null);
  const selRef = useRef<Selection | null>(null);
  selRef.current = sel;

  const goArea = useCallback((ix: Index, i: number) => {
    const a = ix.areas[i];
    engine.current?.clearSelection(); engine.current?.focusArea(a);
    engine.current?.flyTo({ x: a.x, y: a.y, dist: Math.min(9000, Math.max(3200, Math.sqrt(a.km2) * 1300)), polar: 0.9 });
    setSel({ type: 'area', a });
  }, []);
  const goLabel = useCallback((ix: Index, type: string, i: number) => {
    const e = engine.current;
    if (!e) return;
    if (type === 'area') { goArea(ix, i); return; }
    e.clearSelection(); e.focusArea(null);
    if (type === 'mrt') { const s = ix.stations[i]; e.flyTo({ x: s.x, y: s.y, dist: 1100, polar: 0.95 }); setSel({ type: 'station', s }); }
    else { const l = ix.landmarks[i]; e.flyTo({ x: l.x, y: l.y, dist: Math.max(330, l.height * 6.5), polar: 1.1 }); setSel({ type: 'landmark', l }); }
  }, [goArea]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const json = async (f: string) => { const res = await get(DATA + f); if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`); return res.json(); };
      // The list of stations is newer than the one inside index.json, which changes only with the tiles
      const [index, stations] = await Promise.all([json('index.json'), json('stations.json')]), ix: Index = { ...index, stations };
      if (dead || !canvas.current || !labels.current) return;
      const still = new URLSearchParams(location.search).has('still');
      const e = new Engine(canvas.current, labels.current, ix, {
        building: (b) => { engine.current?.focusArea(null); setSel(b ? { type: 'building', b } : null); setHint(false); },
        label: (k, i) => goLabel(ix, k, i),
        status: setStatus, travel: setTrip,
        // Everything that was on the graphics card is gone, and a new start brings it back sooner than anything else
        lost: () => { remember(engine.current); heading(landingRef.current || location.hash ? null : 'map'); if (!recover()) setError('The graphics card stopped twice in a row. Closing other tabs with 3D or video can help.'); },
      }, { still, base: DATA, city: `${import.meta.env.BASE_URL}${__CITY__}/` });
      engine.current = e; finder.current = new Finder(DATA, ix); planner.current = new Navigator(DATA, `${import.meta.env.BASE_URL}${__CITY__}/`);
      if (still) (window as unknown as { sg: Engine }).sg = e;
      setIndex(ix);
      await e.start();
      if (dead) return;
      setReady(true);
      // Parts of a page that opened during an update may be missing
      void outdated().then((old) => { if (old === 'files' && !dead) renew(); });
      if (/^#(game$|race=)/.test(location.hash)) { play(); return; }
      const go = /^#go=(\w+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/.exec(location.hash), way = go && WAYS.find((m) => m.id === go[1]);
      if (way) { e.flyTo({ x: +go[2], y: +go[3], dist: 500, polar: 1.1 }, true); setMode('real'); e.setMode('real'); void e.startTravel(way, { x: +go[2], y: +go[3], heading: +go[4] }); return; }
      const h = location.hash.slice(1).split(',').map(Number);
      if (h.length >= 5 && h.every(Number.isFinite)) {
        e.flyTo({ x: h[0], y: h[1], dist: h[2], polar: h[3], azimuth: h[4] }, true);
        if (h.length === 7) void e.selectBuilding(h[5], h[6]);
      }
    })().catch(async (err) => {
      console.error(err);
      if (dead) return;
      if (await outdated()) renew(); else setError(String(err?.message ?? err));
    });
    return () => { dead = true; engine.current?.dispose(); engine.current = null; finder.current?.dispose(); planner.current?.dispose(); };
  }, [goLabel]);

  // Nothing is drawn behind the title screen once the city is in memory. Somebody who clicked before that is on the way in
  // already when it is ready, and the title screen still covers the city for a moment then
  const resting = useRef(0), inside = useRef(false);
  useEffect(() => {
    if (!landing || !ready || inside.current) return;
    resting.current = window.setTimeout(() => engine.current?.rest(true), 1200);
    return () => clearTimeout(resting.current);
  }, [landing, ready]);
  const title = () => { engine.current?.stopTravel(); close(); setPop(''); setPlan(null); inside.current = false; setLanding(true); };
  const titleRef = useRef(title);
  titleRef.current = title;
  useEffect(() => {
    const open = () => titleRef.current();
    addEventListener('explore-sg:title', open);
    return () => removeEventListener('explore-sg:title', open);
  }, []);

  // The site may be updated while this page is open. It goes on, and loads the new version when nobody is busy with it
  const landingRef = useRef(landing);
  landingRef.current = landing;
  useEffect(() => {
    let old = 0, asked = -20000, touched = performance.now();
    const touch = () => { touched = performance.now(); }, acts = ['pointerdown', 'pointermove', 'wheel', 'keydown'] as const;
    for (const a of acts) addEventListener(a, touch, { passive: true });
    const look = async () => {
      if (document.hidden || performance.now() - asked < 20000) return;
      asked = performance.now();
      const what = await outdated(), t = engine.current?.travel;
      // Unnoticed behind the title screen. New code alone never interrupts anybody
      if (what && landingRef.current && !t?.active) renew();
      else if (what === 'files') old ||= performance.now();
    };
    const every = setInterval(() => {
      const t = engine.current?.travel;
      if (!old) { if (performance.now() - asked > 60000) void look(); return; }
      // Never in the middle of a drive, in the air, or while somebody looks around
      if ((!t?.active || (t.pose.speed < 0.3 && (!t.flight || t.flight.air.landed))) && (document.hidden || performance.now() - touched > 60000)) { remember(engine.current); heading(t?.active || location.hash ? null : 'map'); renew(); }
    }, 2000);
    document.addEventListener('visibilitychange', look); addEventListener('focus', look);
    return () => { clearInterval(every); for (const a of acts) removeEventListener(a, touch); document.removeEventListener('visibilitychange', look); removeEventListener('focus', look); };
  }, []);
  const gone = useCallback(() => { heading(null); setLanding(false); }, []);

  // Keep a shareable address of the current view
  useEffect(() => {
    if (!status || !engine.current || engine.current.travel.active || gameRef.current) return;
    const v = engine.current.view, s = selRef.current;
    const home = Math.abs(v.dist - HOME.dist) < 50 && !s;
    const parts = [v.x.toFixed(0), v.y.toFixed(0), v.dist.toFixed(0), v.polar.toFixed(2), v.azimuth.toFixed(2)];
    if (s?.type === 'building') parts.push(String(s.b.tile), String(s.b.id));
    const next = home ? location.pathname + location.search : `#${parts.join(',')}`;
    if (location.hash !== next) history.replaceState(null, '', next);
  }, [status]);
  // Every few seconds is enough on the way: each new address makes the browser look at the whole page again, about 20 ms
  const place = trip?.mode ? Math.floor(Date.now() / 5000) : 0;
  useEffect(() => { if (place) remember(engine.current); }, [place]);
  useEffect(() => {
    const leave = () => remember(engine.current);
    addEventListener('pagehide', leave);
    return () => removeEventListener('pagehide', leave);
  }, []);
  useEffect(() => { document.documentElement.dataset.time = time; }, [time]);
  useEffect(() => { if (landing) return; const t = setTimeout(() => setHint(false), 14000); return () => clearTimeout(t); }, [landing]);

  const invited = useRef(''), playRef = useRef(() => {});
  useEffect(() => { const on = () => { if (location.hash.startsWith('#race=') && !landingRef.current) playRef.current(); }; addEventListener('hashchange', on); return () => removeEventListener('hashchange', on); }, []);
  const play = () => {
    const e = engine.current;
    if (!e || gameRef.current) return;
    const t = e.travel, { x, y, heading } = t.pose;
    // From a ride the map would open above the street, as "Back to the map" does
    before.current = t.mode ? { view: { ...e.view, x, y, dist: 900, polar: 0.95 }, ride: WAYS.find((m) => m.id === t.mode!.id), at: { x, y, heading } } : { view: e.view, ...(before.current && { ride: before.current.ride, at: before.current.at }) };
    if (t.active) e.stopTravel();
    close(); setPlan(null); setPop(''); setAbout(false); setHint(false);
    invited.current = location.hash;
    gameRef.current = true; setGame(true);
    history.replaceState(null, '', '#game');
  };
  playRef.current = play;
  /** Out of the game. The game itself has put back the engine by the time the next lines run. */
  const [out, setOut] = useState<Experience | null>(null);
  useEffect(() => {
    const e = engine.current, was = before.current;
    if (!out || game || !e) return;
    setOut(null); tripRef.current = null;
    e.setMode(mode); e.setHour(hour);
    history.replaceState(null, '', location.pathname + location.search);
    e.flyTo(was?.view ?? HOME, out === 'explore');
    if (out === 'explore') void start(was?.ride ?? WAYS[0], was?.at);
  }, [out, game, mode, hour]);
  const leaveGame = (to: Experience) => { gameRef.current = false; setGame(false); setOut(to); };
  /** The three ways to enjoy the city. Explore goes on where the last ride ended. */
  const experience = (to: Experience) => {
    if (gameRef.current) { leaveGame(to); return; }
    if (to === 'game') play();
    else if (to === 'map') engine.current?.stopTravel();
    else void start(before.current?.ride ?? WAYS[0], before.current?.at);
  };

  const openSearch = useCallback(() => { finder.current?.open(); }, []);
  const find = useCallback((q: string) => finder.current?.find(q) ?? Promise.resolve(null), []);
  const start = async (m: TravelMode, near?: { x: number; y: number; heading: number }) => {
    const e = engine.current;
    if (!e || (tripRef.current?.mode === m.id && !near)) return;
    setPop(''); setHint(false); setSel(null);
    // Street level is about the real city, so begin in its colours. The style buttons still work.
    if (!e.travel.active) { setMode('real'); e.setMode('real'); }
    if (m.flight && !e.travel.flight) recall(e);
    await e.startTravel(m, near);
  };
  /** From the title screen: onto the ride they chose, in the place they chose, or up above the whole island. */
  const enter = (to: Way) => {
    const e = engine.current;
    if (!e) return;
    // The page may have been open since before an update. The red dot still covers the screen when this answers
    void outdated().then((old) => { if (old === 'files') renew(); });
    inside.current = true; clearTimeout(resting.current);
    e.rest(false);
    // The city opens in daylight unless they chose a sky themselves
    if (picked.current) { setTime(sky); setHour(HOURS[sky]); e.setTime(sky); }
    if (to === 'game') { play(); return; }
    if (to === 'map') { setMode('mini'); e.setMode('mini'); e.rise(); e.reset(); return; }
    const [ride, where] = to.split('@'), m = WAYS.find((m) => m.id === ride) ?? WAYS[0], place = PLACES.find((p) => p.id === where) ?? PLACES[0];
    const at = (m.id === 'boat' && place.boat) || (m.id === 'cablecar' && place.cablecar) || (m.id === 'boat' || m.id === 'cablecar' ? m.home : place.start);
    e.flyTo({ x: at.x + 70, y: at.y + 120, dist: 900, polar: 0.75, azimuth: 0.4 }, true);
    void start(m, at);
  };
  const goPlace = (e: Engine, h: Hit) => {
    e.clearSelection(); e.focusArea(null); setSel({ type: 'place', name: h.label, note: h.note ?? KIND_NAMES[h.kind] ?? '', x: h.x, y: h.y });
    e.flyTo({ x: h.x, y: h.y, dist: ({ h: 2600, w: 4200, g: 1500, r: 1300 } as Record<string, number>)[h.kind] ?? 900, polar: 0.95 });
  };
  const onHit = (h: Hit) => {
    const e = engine.current;
    if (!e || !index) return;
    const mine = ++asked.current, instead = () => { if (mine === asked.current) goPlace(e, h); };
    if (e.travel.flight) { e.travel.flyTo(h.x, h.y, h.label); return; }
    if (e.travel.mode) { setPlan({ to: { name: h.label, x: h.x, y: h.y } }); return; }
    setPop(''); setHint(false);
    if (h.kind === 'a') goArea(index, h.ref!);
    else if (h.kind === 'k') goLabel(index, 'landmark', h.ref!);
    else if (h.kind === 'm') goLabel(index, 'mrt', h.ref!);
    else if (h.tile !== undefined && h.id !== undefined) {
      e.focusArea(null);
      // The way there must not wait for a slow connection, nor for a building that a model made by hand has replaced
      const late = setTimeout(instead, 400);
      e.selectBuilding(h.tile, h.id, true).then((b) => { clearTimeout(late); if (b === null) instead(); }, () => { clearTimeout(late); instead(); });
    } else goPlace(e, h);
  };
  const pickHour = useCallback((h: number) => {
    setHour(h); engine.current?.setHour(h);
    const up = sunHeight(h); setTime(h < 5 || h > 21 || up < -2 ? 'night' : up < 14 ? 'dusk' : 'day');
  }, []);
  const leave = useCallback(() => engine.current?.stopTravel(), []);
  const close = () => { engine.current?.clearSelection(); engine.current?.focusArea(null); setSel(null); };

  return (<>
    <main className={`${mode} ${ready ? 'ready' : ''} ${trip?.mode ? 'trip' : ''} ${plan ? 'planning' : ''} ${game ? 'gaming' : ''}`} inert={landing}>
      <canvas ref={canvas} aria-label="3D map of Singapore" />
      {mode === 'mini' && !trip?.mode && !game && <div className="tiltshift" aria-hidden />}
      <div ref={labels} className="labels" />

      {!game && <>
      <header className="brand"><button aria-label="Explore SG title screen" title="Title screen" onClick={title}><Logo /></button></header>
      {ready && !trip?.mode && !plan && <ModeSwitch now="map" pick={experience} />}
      {!trip?.mode && !plan && <SearchBar main find={find} onOpen={openSearch} onPick={onHit} />}

      <nav className="panel dock" aria-label="View">
        <div className="seg" role="radiogroup" aria-label="Style">
          {MODES.map(([m, n]) => <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); engine.current?.setMode(m); }}>{n}</button>)}
        </div>
        <span className="rule" />
        <div className="seg icons" role="radiogroup" aria-label="Time of day">
          {TIMES.map(([t, icon, n]) => <button key={t} role="radio" aria-checked={time === t} aria-label={n} title={n} onClick={() => { setTime(t); setHour(HOURS[t]); engine.current?.setTime(t); }}><Icon name={icon} /></button>)}
        </div>
        <span className="rule" />
        <button className="tool" aria-expanded={pop === 'places'} aria-label="Neighbourhoods" title="Neighbourhoods" onClick={() => setPop(pop === 'places' ? '' : 'places')}><Icon name="map" /></button>
        <button className="tool" aria-expanded={pop === 'layers'} aria-label="Layers" title="Layers" onClick={() => setPop(pop === 'layers' ? '' : 'layers')}><Icon name="layers" /></button>
      </nav>
      {ready && !trip?.paused && (!plan || trip?.mode) && <TravelSwitch current={trip?.mode ?? ''} busy={!!trip?.loading} start={start} />}
      {trip?.mode && engine.current && (
        <TravelHud state={trip} engine={engine.current} hour={hour} setHour={pickHour} start={start} leave={leave}>
          <ModeSwitch now="explore" pick={experience} />
          <div className="goto"><b>Where to?</b><SearchBar find={find} onOpen={openSearch} onPick={(h) => { engine.current?.travel.setMenu(false); onHit(h); }} /></div>
          <div className="looks" role="radiogroup" aria-label="Style"><b>Style</b>
            {MODES.map(([m, n]) => <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); engine.current?.setMode(m); }}>{n}</button>)}
          </div>
        </TravelHud>
      )}
      {trip?.mode === 'bus' && !trip.paused && index && engine.current && <BusPanel state={trip} engine={engine.current} index={index} base={DATA} />}
      {pop === 'layers' && <LayersPanel parts={engine.current?.city?.list.map((l) => l.m) ?? []} hidden={hidden} part={(id) => { const on = hidden.includes(id); setHidden(on ? hidden.filter((h) => h !== id) : [...hidden, id]); engine.current?.city?.show(id, on); }} on={layers} toggle={(l) => { const on = !layers[l]; setLayers({ ...layers, [l]: on }); engine.current?.setLayer(l, on); }} />}
      {pop === 'places' && index && <PlacesPanel index={index} pick={(i) => { goArea(index, i); setHint(false); if (innerWidth < 720) setPop(''); }} />}
      {mode === 'data' && !pop && <DataLegend kind={kind} setKind={(k) => { setKind(k); engine.current?.setData(k); }} />}

      <div className="panel cam" role="group" aria-label="Camera">
        <button aria-label="Zoom in" title="Zoom in" onClick={() => engine.current?.zoom(0.55)}><Icon name="plus" /></button>
        <button aria-label="Zoom out" title="Zoom out" onClick={() => engine.current?.zoom(1.8)}><Icon name="minus" /></button>
        <button aria-label="Tilt the view" title="Tilt" onClick={() => engine.current?.tilt()}><Icon name="tilt" /></button>
        <button aria-label="Face north" title="Face north" onClick={() => engine.current?.north()}>
          <svg width="20" height="20" viewBox="0 0 24 24" style={{ transform: `rotate(${status?.bearing ?? 0}rad)` }} aria-hidden><path d="M12 3l4 9H8z" fill="#d8432f" /><path d="M12 21l-4-9h8z" fill="currentColor" opacity=".35" /></svg>
        </button>
        <button aria-label="Show all of Singapore" title="Whole island" onClick={() => { close(); engine.current?.reset(); }}><Icon name="home" /></button>
      </div>

      {sel && !plan && index && <Card sel={sel} index={index} onClose={close} onGo={() => { setPop(''); setPlan({ to: spot(sel) }); }} />}
      {ready && index && engine.current && planner.current && <Navigate engine={engine.current} index={index} nav={planner.current} find={find} warm={openSearch} state={trip} plan={plan} setPlan={setPlan} start={start} />}
      {trip && !trip.mode && trip.note && <p className="panel say" role="alert">{trip.note}</p>}
      {ready && hint && !sel && !plan && !trip && !landing && <p className="panel hint">{matchMedia('(pointer: coarse)').matches ? 'Drag to move, pinch to zoom, twist to turn. Tap any building.' : 'Drag to move, scroll to zoom, right-drag to turn. Click any building.'}</p>}

      <footer className="credits">
        <span className="state">{error ? '' : !ready ? 'Raising the city…' : status?.pending ? 'Loading detail…' : `${index?.buildings.toLocaleString('en-SG')} buildings`}</span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        <button onClick={() => setAbout(true)}>About the data</button>
      </footer>
      </>}
      {about && index && <About index={index} parts={engine.current?.city?.list.map((l) => l.m) ?? []} close={() => setAbout(false)} />}
      {error && <div className="veil"><section className="panel about" role="alert"><h2>The city didn’t load</h2><p>{error}</p><button className="primary" onClick={() => location.reload()}>Try again</button></section></div>}
    </main>
    {game && !landing && ready && index && engine.current && planner.current && canvas.current && <Suspense fallback={<p className="panel say">Opening your passport…</p>}><GameMode engine={engine.current} ways={planner.current} canvas={canvas.current} index={index} trip={trip} switcher={<ModeSwitch now="game" pick={experience} />} onExit={experience} link={invited.current} /></Suspense>}
    {landing && <Landing going={entering} ready={ready} failed={!!error} time={sky} setTime={(t) => { picked.current = true; setSky(t); }} onEnter={enter} onGone={gone} />}
  </>);
}
