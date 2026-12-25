import { useEffect, useState } from 'react';
import type { Engine } from '../engine/Engine';
import { MODES } from '../travel/modes';
import type { Route, TravelMode, TravelState } from '../travel/types';
import { Icon } from './icons';

/** Ways to travel. Always in the same place, so changing craft on the move is one click. */
export function TravelSwitch({ current, busy, start }: { current: string; busy: boolean; start(m: TravelMode): void }) {
  return (
    <nav className="panel ways" aria-label="Travel through Singapore" aria-busy={busy}>
      {MODES.map((m) => <button key={m.id} aria-pressed={current === m.id} onClick={() => start(m)}><Icon name={m.icon} size={22} /><span>{m.name}</span></button>)}
    </nav>
  );
}

const min = (m: number, speed: number) => { const s = m / speed; return s < 90 ? 'about a minute' : `about ${Math.round(s / 60)} min`; };
const len = (p: ArrayLike<number>) => { let d = 0; for (let i = 2; i < p.length; i += 2) d += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return d; };

export function TravelHud({ state, engine }: { state: TravelState; engine: Engine }) {
  const t = engine.travel, mode = MODES.find((m) => m.id === state.mode), [open, setOpen] = useState(false), [routes, setRoutes] = useState<Route[] | null>(null), [help, setHelp] = useState(true);
  const coarse = matchMedia('(pointer: coarse)').matches;
  useEffect(() => { setOpen(false); setRoutes(null); setHelp(true); const h = setTimeout(() => setHelp(false), 9000); return () => clearTimeout(h); }, [state.mode]);
  useEffect(() => { if (open && !routes && mode) t.routes(mode).then(setRoutes).catch(() => setRoutes([])); }, [open, routes, mode, t]);
  if (!mode) return null;
  const r = state.route, kmh = Math.round(state.speed * 3.6);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); t.pad(k, true); },
    onPointerUp: () => t.pad(k, false), onPointerCancel: () => t.pad(k, false), onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const message = state.warning ?? (state.note || (r ? (r.waiting ? `At ${r.next}` : r.next ? `Next: ${r.next}${r.nextIn !== undefined ? `, ${r.nextIn < 950 ? `${Math.max(10, Math.round(r.nextIn / 10) * 10)} m` : `${(r.nextIn / 1000).toFixed(1)} km`}` : ''}` : r.progress > 0.999 ? 'You have arrived' : '') : help && !coarse ? 'Arrow keys or WASD to move, drag to look around' : ''));
  return (
    <>
      {open && (
        <section className="panel pop trips" aria-label="Guided routes">
          <h3>{mode.name} routes</h3>
          <div className="scroll">
            {routes?.map((q) => <button key={q.id} aria-current={r?.id === q.id} onClick={() => { t.follow(q); setOpen(false); }}><span>{q.name}<small>{q.note}</small></span><small>{(len(q.points) / 1000).toFixed(1)} km<br />{min(len(q.points), q.speed)}</small></button>)}
            {!routes && <p>Loading routes…</p>}
            {routes?.length === 0 && <p>No routes for this yet. Explore freely instead.</p>}
          </div>
        </section>
      )}
      {message && <p className={`panel say ${state.warning ? 'warn' : ''}`} role="status">{message}</p>}
      <section className="panel hud" aria-label={`${mode.name} controls`}>
        <div className="speed"><b>{kmh}</b><small>km/h</small></div>
        <div className="where">
          <strong>{state.name ?? mode.name}</strong>
          <small>{r ? r.name : state.limit ? `${state.limitGuess ? 'Typical limit' : 'Limit'} ${Math.round(state.limit * 3.6)} km/h` : 'Free exploration'}</small>
          {r && <i className="bar"><i style={{ width: `${r.progress * 100}%` }} /></i>}
        </div>
        <div className="acts">
          {r ? <button className="tool" aria-label={r.paused ? 'Continue' : 'Pause'} title={r.paused ? 'Continue (P)' : 'Pause (P)'} onClick={() => t.pause()}><Icon name={r.paused ? 'play' : 'pause'} /></button>
            : <button className="tool" aria-label="Turn round" title="Turn round (T)" onClick={() => t.turn()}><Icon name="turn" /></button>}
          {mode.routes && (r ? <button className="text" onClick={() => t.follow(null)}>Explore freely</button> : <button className="text" aria-expanded={open} onClick={() => setOpen(!open)}>Guided routes</button>)}
          <button className="tool" aria-pressed={state.view === 'first'} aria-label={state.view === 'first' ? 'View from behind' : 'View from the seat'} title={state.view === 'first' ? 'View from behind (C)' : 'View from the seat (C)'} onClick={() => t.setView(state.view === 'first' ? 'third' : 'first')}><Icon name="eye" /></button>
          <button className="tool" aria-label={state.sound ? 'Turn sound off' : 'Turn sound on'} title={state.sound ? 'Sound off' : 'Sound on'} onClick={() => t.setSound(!state.sound)}><Icon name={state.sound ? 'sound' : 'mute'} /></button>
          <button className="text leave" title="Back to the map (Esc)" onClick={() => engine.stopTravel()}>Leave</button>
        </div>
      </section>
      {coarse && (
        <div className="pads">
          <div><button className="panel" aria-label="Steer left" {...hold('left')}><Icon name="left" size={26} /></button><button className="panel" aria-label="Steer right" {...hold('right')}><Icon name="right" size={26} /></button></div>
          <div><button className="panel" aria-label="Brake" {...hold('down')}><Icon name="down" size={26} /></button><button className="panel" aria-label="Go" {...hold('up')}><Icon name="up" size={26} /></button></div>
        </div>
      )}
    </>
  );
}
