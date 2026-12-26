import { useMemo, useRef, useState } from 'react';
import type { Index } from '../../data/schema';
import { AREAS, KINDS, ORDER, PLACES, place, suits, type Place } from '../core/data';
import { areaShare, areasDone, island } from '../core/count';
import { AREA_XP } from '../core/progress';
import { RIDES, type Game } from '../Game';
import { Bar, Glyph, Snap } from './parts';

type Box = [number, number, number, number];
/** The main island and what lies close to it. */
const WHOLE: Box = [-24500, -17500, 47000, 36000];
/** From pale to deep jade as an area fills up. */
const fill = (s: number) => (s === 1 ? '#0f6b57' : s === 0 ? '#e9e2cf' : `color-mix(in oklab, #cfe3cf, #3f9c7d ${Math.round(s * 100)}%)`);

export function Island({ game, index }: { game: Game; index: Index }) {
  const { save } = game, [area, setArea] = useState(''), [at, setAt] = useState(''), [mode, setMode] = useState(game.engine.travel.mode?.id ?? save.at.mode);
  const svg = useRef<SVGSVGElement>(null), [box, setBox] = useState<Box>(WHOLE), anim = useRef(0);
  const paths = useMemo(() => index.areas.map((a) => { let d = ''; for (let i = 0; i < a.outline.length; i += 2) d += `${i ? 'L' : 'M'}${a.outline[i]} ${-a.outline[i + 1]}`; return { a, d: `${d}Z` }; }), [index]);
  const go = (to: Box) => {
    cancelAnimationFrame(anim.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setBox(to); return; }
    const from = box, t0 = performance.now();
    const step = (now: number) => { const t = Math.min(1, (now - t0) / 520), e = 1 - (1 - t) ** 3; setBox(from.map((v, i) => v + (to[i] - v) * e) as Box); if (t < 1) anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
  };
  const open = (name: string) => {
    setArea(name); setAt('');
    const o = index.areas.find((a) => a.name === name)?.outline;
    if (!o) { go(WHOLE); return; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); y0 = Math.min(y0, -o[i + 1]); y1 = Math.max(y1, -o[i + 1]); }
    const w = Math.max(x1 - x0, (y1 - y0) * 1.7, 2600) * 1.25, h = w / 1.7;
    go([(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h]);
  };
  // Hidden places show only once they are found. Others are a hollow dot until then
  const shown = PLACES.filter((p) => (area ? p.area === area || p.kind === 'waters' : p.kind !== 'neighbourhood' || save.found[p.id]) && (p.kind !== 'hidden' || save.found[p.id])), dot = box[2] / (innerWidth < 860 ? 75 : 130);
  const p = place.get(at), found = p && save.found[p.id], here = game.engine.travel.active ? game.engine.travel.pose : save.at, info = index.areas.find((a) => a.name === area), list = AREAS.get(area) ?? [];
  const ways = RIDES.filter((m) => (p ? suits(p, m.id) : m.id !== 'boat')), way = ways.find((m) => m.id === mode) ?? ways[0];
  const verb = { car: 'Drive', boat: 'Sail', helicopter: 'Fly' }[way.id as string] ?? 'Ride';
  const count = list.filter((q) => save.found[q.id]).length;
  // Names that would lie over another one wait until their place is chosen
  const names: Place[] = [];
  if (area) for (const q of [...(p ? [p] : []), ...list]) if (shown.includes(q) && !names.includes(q) && !names.some((o) => Math.abs(o.y - q.y) < dot * 2.6 && Math.abs(o.x - q.x) < (o.name.length + q.name.length) * dot * 0.62)) names.push(q);
  const Item = ({ q }: { q: Place }) => <li><button aria-current={q.id === at} className={save.found[q.id] ? 'got' : ''} onClick={() => setAt(q.id)}><i style={{ background: KINDS[q.kind].colour }} />{q.kind === 'hidden' && !save.found[q.id] ? 'Something hidden' : q.name}<span>{save.found[q.id] ? <Glyph name="check" size={16} /> : `${KINDS[q.kind].xp} XP`}</span></button></li>;
  return (
    <section className="island">
      <div className="sheet-map">
        <svg ref={svg} viewBox={box.join(' ')} role="group" aria-label="Map of what you found" onClick={(e) => { if (e.target === svg.current) open(''); }}>
          {paths.map(({ a, d }) => { const has = AREAS.has(a.name), s = areaShare(save, a.name); return (
            <path key={a.name} d={d} className={area === a.name ? 'on' : ''} style={{ fill: has ? fill(s) : '#e4dfd2' }} role={has ? 'button' : undefined} tabIndex={has ? 0 : undefined} aria-label={has ? `${a.name}, ${Math.round(s * 100)}% found` : undefined}
              onClick={() => has && open(a.name)} onKeyDown={(e) => { if (has && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(a.name); } }}><title>{a.name}</title></path>); })}
          {shown.map((q) => { const got = !!save.found[q.id], on = q.id === at; return <circle key={q.id} cx={q.x} cy={-q.y} r={dot * (on ? 1.5 : got ? 1 : 0.72)} fill={got ? KINDS[q.kind].colour : '#fff8ea'} stroke={got ? '#fff8ea' : KINDS[q.kind].colour} strokeWidth={dot * 0.32} className={on ? 'on' : ''} onClick={() => { if (q.area && q.area !== area) open(q.area); setAt(q.id); }}><title>{q.name}</title></circle>; })}
          {names.map((q) => <text key={q.id} x={q.x} y={-q.y - dot * 1.7} fontSize={dot * 2.1} strokeWidth={dot * 0.5}>{q.name}</text>)}
          <g transform={`translate(${here.x} ${-here.y}) rotate(${(here.heading * 180) / Math.PI}) scale(${dot})`} className="me"><path d="M0-2.600 1.800 2 0 1-1.800 2Z" /></g>
        </svg>
        <ul className="kinds">{ORDER.map((k) => <li key={k}><i style={{ background: KINDS[k].colour }} />{KINDS[k].many}</li>)}</ul>
      </div>
      <aside>
        {p ? <>
          <button className="g-back" onClick={() => setAt('')}><Glyph name="back" size={18} />{area || 'Whole island'}</button>
          <Snap id={p.id} icon={p.kind} colour={KINDS[p.kind].colour} />
          <p className="kind" style={{ color: KINDS[p.kind].colour }}>{KINDS[p.kind].one}</p>
          <h2>{p.kind === 'hidden' && !found ? 'Something hidden' : p.name}</h2>
          <p>{found ? p.note ?? p.area : p.kind === 'hidden' ? p.clue : 'Not found yet. Go there to put it into your passport.'}</p>
          {(found || p.kind === 'waters') && <p className="when">{found ? `Found on ${new Date(found).toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Every water can be reached from here.'}</p>}
        </> : area && info ? <>
          <button className="g-back" onClick={() => open('')}><Glyph name="back" size={18} />Whole island</button>
          <h2>{area}</h2>
          <p>{count} of {list.length} found{count < list.length ? `. Find them all for ${AREA_XP} XP.` : '. Every corner of it.'}</p>
          <Bar at={count / list.length} label={`${area} found`} />
          <ul className="finds">{[...list].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((q) => <Item key={q.id} q={q} />)}</ul>
        </> : <>
          <h2>{(island(save) * 100).toFixed(island(save) < 0.1 ? 1 : 0)}% of Singapore</h2>
          <p>{Object.keys(save.found).length} of {PLACES.length} places found, and {areasDone(save)} of {AREAS.size} areas complete. Choose an area to see what waits there.</p>
          <Bar at={island(save)} label="Singapore found" />
          <ul className="finds areas">{[...AREAS].map(([n, l]) => ({ n, l, s: areaShare(save, n) })).sort((a, b) => (b.s % 1) - (a.s % 1) || (a.n < b.n ? -1 : 1)).map(({ n, l, s }) => <li key={n}><button onClick={() => open(n)}>{n}<span>{s === 1 ? <Glyph name="check" size={16} /> : `${l.filter((q) => save.found[q.id]).length} / ${l.length}`}</span></button></li>)}</ul>
        </>}
        {(p ? found || p.kind === 'waters' : info) && <div className="set-off">
          {ways.length > 1 && <div className="g-ways" role="radiogroup" aria-label="Go by">{ways.map((m) => <button key={m.id} role="radio" aria-checked={m.id === way.id} aria-label={m.name} title={m.name} onClick={() => setMode(m.id)}><Glyph name={m.id} /></button>)}</div>}
          <button className="g-go" onClick={() => void game.travelTo(way.id, p ?? { x: info!.x, y: info!.y })}>{verb} from here</button>
        </div>}
      </aside>
    </section>
  );
}
