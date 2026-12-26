import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Time } from '../engine/palette';
import { heading } from '../data/version';
import { MODES } from '../travel/modes';
import { Icon } from '../ui/icons';
import { Logo } from './Logo';
import { TALL, WIDE } from './logo';
import { allows, PLACES } from './places';
import { Scene } from './scene';
import './landing.css';

/** A ride and where it starts, such as `car@glam`, or `map`, or `game`. */
export type Way = string;
const clock = () => new Date().toLocaleTimeString('en-SG', { timeZone: 'Asia/Singapore', hour: 'numeric', minute: '2-digit' });
/** What the sky is doing in Singapore right now. The sun sets close to seven all year. */
export const skyNow = (): Time => {
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Singapore' }).split(':').map(Number), t = h + m / 60;
  return t >= 7 && t < 18.5 ? 'day' : (t >= 18.5 && t < 19.6) || (t >= 6.4 && t < 7) ? 'dusk' : 'night';
};
const SHORT: Record<string, string> = { scooter: 'Scooter' };
/** Milliseconds at a place, with the way there. */
const STAY = 7500;
const SKIES: [Time, string, string][] = [['day', 'sun', 'Day'], ['dusk', 'dusk', 'Dusk'], ['night', 'moon', 'Night']];

export function Landing({ going, ready, failed, time, setTime, onEnter, onGone }: { /** Already on the way in, after the page had to be loaded again. */ going: Way | null; ready: boolean; failed: boolean; time: Time; setTime(t: Time): void; onEnter(w: Way): void; onGone(): void }) {
  const root = useRef<HTMLDivElement>(null), back = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null), art = useRef<HTMLHeadingElement>(null), dock = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null);
  const [tall, setTall] = useState(innerWidth / innerHeight < 0.95), [want, setWant] = useState(going), [ride, setRide] = useState(going?.includes('@') ? going.split('@')[0] : 'bicycle'), [place, setPlace] = useState((going ?? '').split('@')[1] ?? PLACES[0].id), [phase, setPhase] = useState<'' | 'dive' | 'open'>(''), [now, setNow] = useState(clock);
  const held = useRef(new Set<string>());
  const cb = useRef({ onEnter, onGone }); cb.current = { onEnter, onGone };

  const lay = useCallback(() => {
    const s = scene.current, el = art.current, w = innerWidth, h = innerHeight, t = w / h < 0.95, l = t ? TALL : WIDE;
    if (!s || !el) return;
    setTall(t);
    // The logo stands just above the rooftops, as large as the sky allows
    const { roof } = s.resize(w, h, (dock.current?.offsetHeight ?? 90) + (h < 560 ? 18 : t ? 34 : 40)), top = t ? h * 0.1 : h < 560 ? 14 : Math.max(58, h * 0.085), k = Math.max(0.05, Math.min((w * (t ? 0.88 : h < 560 ? 0.5 : 0.84)) / l.w, (roof - top) / (l.h - 10)));
    const x = (w - l.w * k) / 2, y = t ? (Math.max(58, h * 0.07) + roof - l.h * k) / 2 : roof - (l.base + 15) * k - 8;
    Object.assign(el.style, { width: `${l.w * k}px`, height: `${l.h * k}px`, transform: `translate(${x}px, ${y}px)` });
    const [dx, dy, dr] = l.dot;
    s.setRoof(y + l.h * k);
    s.setSun(x + dx * k, y + dy * k, dr * k);
    root.current?.style.setProperty('--x', `${x + dx * k}px`); root.current?.style.setProperty('--y', `${y + dy * k}px`); root.current?.style.setProperty('--r', `${dr * k}px`);
  }, []);

  useLayoutEffect(() => {
    const s = (scene.current = new Scene(back.current!, front.current!, time));
    s.arrive = setPlace;
    lay(); s.step(0); s.start();
    // The options can grow after the first picture, for example when the font arrives
    const grown = new ResizeObserver(lay); grown.observe(dock.current!);
    addEventListener('resize', lay);
    document.documentElement.dataset.landing = '';
    return () => { s.stop(); grown.disconnect(); removeEventListener('resize', lay); delete document.documentElement.dataset.landing; };
    // The scene follows `time` in its own effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lay]);
  useEffect(() => { scene.current?.setSky(time); }, [time]);
  useEffect(() => { scene.current?.choose(ride); }, [ride]);
  useEffect(() => { scene.current?.go(place); }, [place]);
  // Boats need water and the cable car has one line, so one choice may move the other
  const at = PLACES.find((q) => q.id === place) ?? PLACES[0];
  const takeRide = (id: string) => { setTouring(false); setRide(id); if (!allows(at, id)) setPlace(PLACES.find((q) => allows(q, id))!.id); };
  const takePlace = (id: string) => { setTouring(false); setPlace(id); if (!allows(PLACES.find((q) => q.id === id)!, ride)) setRide('bicycle'); };
  // Until somebody chooses, the ride goes on from place to place by itself
  const [touring, setTouring] = useState(!going && !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!touring || want) return;
    const i = setTimeout(() => setPlace(PLACES[(PLACES.findIndex((q) => q.id === place) + 1) % PLACES.length].id), STAY);
    return () => clearTimeout(i);
  }, [touring, place, want]);
  useEffect(() => { const i = setInterval(() => setNow(clock()), 5000); return () => clearInterval(i); }, []);

  const choice = `${ride}@${place}`, choiceRef = useRef(choice); choiceRef.current = choice;
  const takeRideRef = useRef(takeRide); takeRideRef.current = takeRide;
  // A and D, or the arrows, move along the bay. 1 to 6 choose the ride, as they do in the city
  useEffect(() => {
    const side = (k: string) => (/^(a|ArrowLeft)$/i.test(k) ? 'l' : /^(d|ArrowRight)$/i.test(k) ? 'r' : '');
    const steer = () => { const h = held.current; scene.current?.steer((h.has('r') ? 1 : 0) - (h.has('l') ? 1 : 0)); };
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); setWant((w) => w ?? choiceRef.current); }
      if (MODES[+e.key - 1]) takeRideRef.current(MODES[+e.key - 1].id);
      if (side(e.key)) { e.preventDefault(); held.current.add(side(e.key)); setTouring(false); steer(); }
    };
    const up = (e: KeyboardEvent) => { held.current.delete(side(e.key)); steer(); }, clear = () => { held.current.clear(); steer(); };
    addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', clear); addEventListener('pointerup', clear); addEventListener('pointercancel', clear);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', clear); removeEventListener('pointerup', clear); removeEventListener('pointercancel', clear); };
  }, []);
  const press = (e: React.PointerEvent) => {
    if (scene.current?.tap(e.clientX, e.clientY)) return;
    const d = e.clientX > innerWidth / 2 ? 'r' : 'l'; held.current.add(d); setTouring(false); scene.current?.steer(d === 'r' ? 1 : -1);
  };

  useEffect(() => { if (want) heading(want); }, [want]);
  // The red dot swallows the screen, then opens onto the real city
  useEffect(() => {
    if (!want || !ready || phase) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPhase('dive');
    cb.current.onEnter(want); // at once, because sound may only start from a click
    setTimeout(() => { setPhase('open'); setTimeout(() => cb.current.onGone(), calm ? 60 : 950); }, calm ? 0 : 620);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, ready]);
  useEffect(() => { if (failed) onGone(); }, [failed, onGone]);

  const waiting = !!want && !ready;
  // What each way in is called and what it leads to. Words at odd places in the title stay on the smallest screens
  const vehicle = (SHORT[ride] ?? MODES.find((m) => m.id === ride)!.name).toLowerCase();
  const WAYS: [string, Way, string, string[], string][] = [
    ['start', choice, MODES.find((m) => m.id === ride)!.icon, ['', 'Explore', ` ${at.name}`], `Set off by ${vehicle}`],
    ['play', 'game', 'trophy', ['', 'Play', ' the game'], 'Missions, races and places to find'],
    ['over', 'map', 'map', ['Open the ', 'map'], 'Search and see the whole island'],
  ];
  return (
    <div ref={root} className={`landing ${phase}`} data-sky={time} role="dialog" aria-label="Explore SG" onPointerMove={(e) => { if (e.pointerType === 'mouse') scene.current?.glance((e.clientX / innerWidth) * 2 - 1); }}>
      <canvas ref={back} aria-hidden />
      <h1 ref={art} className="mark"><Logo tall={tall} /></h1>
      <canvas ref={front} aria-hidden onPointerDown={press} />
      <div className="sky">
        <span>{now} in Singapore</span>
        <div className="seg icons" role="radiogroup" aria-label="Time of day">
          {SKIES.map(([t, icon, n]) => <button key={t} role="radio" aria-checked={time === t} aria-label={n} title={n} onClick={() => setTime(t)}><Icon name={icon} /></button>)}
        </div>
      </div>
      <div ref={dock} className="go">
        <div className="stops" role="radiogroup" aria-label="Choose where to start" style={{ '--at': PLACES.indexOf(at), '--n': PLACES.length } as React.CSSProperties}>
          {PLACES.map((q) => <button key={q.id} data-place={q.id} role="radio" aria-checked={place === q.id} disabled={waiting} onClick={() => takePlace(q.id)}><i /><span>{q.name}</span></button>)}
        </div>
        <div className="rides" role="radiogroup" aria-label="Choose your ride">
          {MODES.map((m) => <button key={m.id} data-way={m.id} role="radio" aria-checked={ride === m.id} aria-label={m.name} disabled={waiting} onClick={() => takeRide(m.id)}><Icon name={m.icon} size={26} /><span>{SHORT[m.id] ?? m.name}</span></button>)}
        </div>
        <div className="choose">
          {WAYS.map(([key, to, icon, title, about]) => (
            <button key={key} className={key} autoFocus={key === 'start'} disabled={waiting} aria-label={`${title.join('')}. ${about}`} onClick={() => setWant(to)}>
              <Icon name={icon} size={30} />
              <span><b>{waiting && want === to ? 'Raising the city…' : title.map((w, n) => (n % 2 ? w : <em key={n}>{w}</em>))}</b><small>{about}</small></span>
            </button>
          ))}
        </div>
      </div>
      <p className="steering">{matchMedia('(pointer: coarse)').matches ? 'Press and hold either side to move' : <><kbd>A</kbd><kbd>D</kbd> drive on</>}</p>
      <i className="iris" aria-hidden />
    </div>
  );
}
