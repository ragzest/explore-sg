import { CATEGORIES, FLATS, HEIGHT_SOURCES, LINE_COLOURS, LINE_NAMES, lineOfCode, type Area, type Index, type Landmark, type Station } from '../data/schema';
import { toLatLon } from '../data/svy21';
import type { Picked } from '../engine/Engine';
import { Icon } from './icons';

export type Selection = { type: 'building'; b: Picked } | { type: 'area'; a: Area } | { type: 'station'; s: Station } | { type: 'landmark'; l: Landmark } | { type: 'place'; name: string; note: string; x: number; y: number };
/** Where to go for each of them. */
export function spot(sel: Selection): { name: string; x: number; y: number } {
  if (sel.type === 'area') return { name: sel.a.name, x: sel.a.x, y: sel.a.y };
  if (sel.type === 'station') return { name: `${sel.s.name} station`, x: sel.s.x, y: sel.s.y };
  if (sel.type === 'landmark') return { name: sel.l.name, x: sel.l.x, y: sel.l.y };
  if (sel.type === 'place') return { name: sel.name, x: sel.x, y: sel.y };
  const { b } = sel;
  return { name: b.meta.b ? `Blk ${b.meta.b}${b.meta.s ? ` ${b.meta.s}` : ''}` : b.meta.n ?? CATEGORIES[b.cat], x: b.x, y: b.y };
}
const num = (n: number) => n.toLocaleString('en-SG');

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export function Card({ sel, index, onClose, onGo }: { sel: Selection; index: Index; onClose(): void; onGo(): void }) {
  let title = '', sub: React.ReactNode = '', body: React.ReactNode = null, foot: React.ReactNode = null;
  if (sel.type === 'building') {
    const { b } = sel, m = b.meta, hdb = !!m.b, est = b.src > 2;
    const [lat, lon] = toLatLon(b.x + index.origin[0], b.y + index.origin[1]);
    title = hdb ? `Blk ${m.b}` : m.n ?? CATEGORIES[b.cat];
    sub = hdb ? m.s ?? 'Street not on record' : m.n ? CATEGORIES[b.cat] : 'No name on record';
    const rows: [string, React.ReactNode][] = [];
    if (hdb) rows.push(['Type', CATEGORIES[b.cat]]);
    if (hdb && m.n && !/^(blk|block)?\s*\d+\w?$/i.test(m.n)) rows.push(['Known as', m.n]);
    if (m.f) rows.push(['Flat model', m.f === 'Dbss' ? 'DBSS' : m.f]);
    if (m.p) rows.push(['Postal code', m.p]);
    if (b.year) rows.push(['Completed', b.year]);
    rows.push([est ? 'Storeys (estimate)' : 'Storeys', est ? `about ${b.levels}` : b.levels], [b.src === 1 ? 'Height' : 'Height (estimate)', `${b.src === 1 ? '' : 'about '}${Math.round(b.height)} m`]);
    rows.push(['Above sea level', `about ${Math.round(b.ground)} m`]);
    if (m.u) rows.push(['Homes', num(m.u)]);
    if (m.t) rows.push(['Flat types', m.t.flatMap((n, i) => (n ? [`${num(n)} ${FLATS[i]}`] : [])).join(', ')]);
    body = <Facts rows={rows} />;
    foot = (
      <>
        <p className={`source ${est ? 'est' : ''}`}>{HEIGHT_SOURCES[b.src]}.{hdb && b.year ? ` HDB record, ${index.hdb}.` : ''}</p>
        <p className="coords">
          <a href={`https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`} target="_blank" rel="noreferrer">{lat.toFixed(5)}, {lon.toFixed(5)}</a>
          {m.o && <a href={`https://www.openstreetmap.org/${m.o[0] === 'r' ? 'relation' : 'way'}/${m.o.slice(1)}`} target="_blank" rel="noreferrer">OpenStreetMap</a>}
        </p>
      </>
    );
  } else if (sel.type === 'area') {
    const { a } = sel;
    title = a.name; sub = 'Planning area';
    const rows: [string, React.ReactNode][] = [['Land area', `${a.km2} km²`]];
    if (a.blocks) rows.push(['HDB blocks', num(a.blocks)], ['HDB homes', num(a.homes)], ['Typical block built', a.year]);
    body = <Facts rows={rows} />;
    foot = a.blocks ? <p className="source">Counts cover the blocks matched on this map.</p> : null;
  } else if (sel.type === 'station') {
    const { s } = sel, lines = [...new Set(s.codes.map(lineOfCode))].filter((l) => l < 9);
    title = s.name; sub = lines.length > 1 ? 'Interchange station' : 'Station';
    body = <ul className="lines">{lines.map((l) => <li key={l}><i style={{ background: LINE_COLOURS[l] }} />{l < 7 ? `${LINE_NAMES[l]} Line` : LINE_NAMES[l]}<b>{s.codes.filter((c) => lineOfCode(c) === l).join(' ')}</b></li>)}</ul>;
  } else if (sel.type === 'place') {
    title = sel.name; sub = sel.note;
  } else {
    const { l } = sel;
    title = l.name; sub = 'Landmark';
    body = <><p className="note">{l.note}</p><Facts rows={[['Height', `about ${l.height} m`]]} /></>;
    foot = <p className="source">Real footprint and position. Details are stylised by hand.</p>;
  }
  return (
    <section className="panel card" aria-live="polite">
      <header><div><h2>{title}</h2><p>{sub}</p></div><button className="bare" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button></header>
      <button className="primary go" onClick={onGo}><Icon name="route" size={18} />Go here</button>
      {body}{foot && <footer>{foot}</footer>}
    </section>
  );
}
