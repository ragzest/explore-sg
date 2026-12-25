import { useEffect, useMemo, useRef, useState } from 'react';
import type { BusNetwork, BusTrip } from '../data/bus';
import type { Index } from '../data/schema';
import type { Engine } from '../engine/Engine';
import { busNetwork, busTunnels, tripRoute, tripRouteId } from '../travel/busroute';
import { showTrip } from '../travel/modes/bus';
import type { TravelState } from '../travel/types';
import { Icon } from './icons';

const OPERATORS: Record<string, string> = { SBST: 'SBS Transit', SMRT: 'SMRT Buses', TTS: 'Tower Transit', GAS: 'Go-Ahead Singapore' };
const clock = (t: string) => (/^\d{4}$/.test(t) ? `${t.slice(0, 2)}:${t.slice(2)}` : '');

/** Pick a service, see where it is going, and skip along its stops. */
export function BusPanel({ state, engine, index, base }: { state: TravelState; engine: Engine; index: Index; base: string }) {
  const [net, setNet] = useState<BusNetwork | null>(null), [map, setMap] = useState<Awaited<ReturnType<typeof busTunnels>>>(undefined), [failed, setFailed] = useState(false), [text, setText] = useState(''), [picking, setPicking] = useState(false), [small, setSmall] = useState(() => innerWidth < 720);
  const list = useRef<HTMLOListElement>(null), t = engine.travel, r = state.route;
  useEffect(() => { const ctx = { index, url: (p: string) => new URL(`${base}${p}`, location.href).href }; busNetwork(ctx).then(setNet).catch(() => setFailed(true)); void busTunnels(ctx).then(setMap); }, [index, base]);
  const trip = useMemo(() => net?.trips.find((x) => tripRouteId(x) === r?.id) ?? null, [net, r?.id]);
  const back = useMemo(() => (trip && net?.trips.find((x) => x.no === trip.no && x.way !== trip.way)) || null, [net, trip]);
  const choose = picking || !trip;
  // The stops near the bus change slowly, so look again only every 200 m
  const cell = `${Math.round(t.pose.x / 200)},${Math.round(t.pose.y / 200)}`;
  const near = useMemo(() => (net && choose ? net.near(t.pose.x, t.pose.y, 500) : []), [net, choose, cell]); // eslint-disable-line
  const found = useMemo(() => net?.find(text) ?? [], [net, text]);

  const stops = trip ? t.stops() : [], next = r?.stop ?? 0;
  useEffect(() => {
    const ol = list.current, li = ol?.children[Math.max(0, next - 1)] as HTMLElement | undefined;
    if (ol && li) ol.scrollTo({ top: li.offsetTop - ol.offsetTop - 6, behavior: 'smooth' });
  }, [next, trip, choose, small]);

  const board = (x: BusTrip, stop = 0) => { if (!net) return; showTrip(x); t.follow(tripRoute(net, x, map), 0, stop); setPicking(false); setText(''); };
  const row = (x: BusTrip, stop: number, note: string) => (
    <li key={x.id}><button onClick={() => board(x, stop)}><b className="no">{x.no}</b><span>{x.to}<small>{note}</small></span></button></li>
  );
  const arrived = !!trip && !!r && r.progress > 0.998;

  return (
    <section className={`panel bus ${small ? 'small' : ''}`} aria-label="Bus service">
      <header>
        {trip ? <><b className="no">{trip.no}</b><div><strong>To {trip.to}</strong><small>{OPERATORS[trip.operator] ?? trip.operator}{clock(trip.first) && `, ${clock(trip.first)} to ${clock(trip.last)}`}</small></div></> : <div><strong>Choose a bus</strong><small>{net ? `${new Set(net.trips.map((x) => x.no)).size} services` : failed ? 'Services did not load' : 'Loading services…'}</small></div>}
        <button className="bare" aria-label={small ? 'Show the stops' : 'Hide the stops'} aria-expanded={!small} onClick={() => setSmall(!small)}><Icon name={small ? 'plus' : 'minus'} size={18} /></button>
      </header>
      {!small && choose && net && (
        <>
          <label className="find"><Icon name="search" size={17} /><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setPicking(false); setText(''); } if (e.key === 'Enter' && found[0]) board(found[0]); }} placeholder="Bus number, stop or street" aria-label="Find a bus" /></label>
          <ol className="scroll services">
            {text ? found.map((x) => row(x, 0, `From ${x.from}, ${x.stops.length} stops`)) : near.slice(0, 24).map((n) => row(n.trip, n.stop, `From ${net.stops[n.trip.stops[n.stop]].name}`))}
            {text && !found.length && <li className="none">No service matches that</li>}
            {!text && !near.length && <li className="none">No stop nearby. Search for a service, such as 190 or 65</li>}
          </ol>
          {trip && <footer><button onClick={() => { setPicking(false); setText(''); }}>Stay on {trip.no}</button><button onClick={() => { showTrip(null); t.follow(null); setPicking(false); setText(''); }}>Drive it yourself</button></footer>}
        </>
      )}
      {!small && !choose && net && trip && (
        <>
          <ol className="scroll stops" ref={list}>
            {trip.stops.map((id, i) => (
              <li key={i} className={i < next ? 'past' : i === next ? 'next' : ''}><button title={`Go to ${net.stops[id].name}`} onClick={() => t.seek(Math.max(0, stops[i].s - (i ? 60 : 0)))}><i /><span>{net.stops[id].name}<small>{net.stops[id].road}, {net.stops[id].code}</small></span></button></li>
            ))}
          </ol>
          <footer>
            {arrived && back ? <button onClick={() => board(back)}>Ride back to {back.to}</button> : <button disabled={next >= stops.length} onClick={() => t.seek(Math.max(0, stops[Math.min(stops.length - 1, r?.waiting ? next + 1 : next)].s - 60))}>Skip to next stop</button>}
            <button onClick={() => setPicking(true)}>Change bus</button>
          </footer>
        </>
      )}
    </section>
  );
}
