import { useEffect, useRef, useState } from 'react';
import { GARAGE, type VehicleId } from '../../travel/garage';
import { HULLS } from '../../travel/modes/boats';
import { AIR_RIDE } from '../../travel/handling';
import { vehicle } from '../../travel/vehicles';
import { COATS, how, item, ITEMS, met, SHELVES, TIERS, type Shelf } from '../core/garage';
import { Stage } from '../stage';
import { RIDES, type Game } from '../Game';
import { Glyph } from './parts';

/** Bars from 0 to 1, against the best of the same kind. */
function stats(id: string): [string, number, string][] {
  const v = vehicle(id);
  if (!v) { const top = { bumboat: 6, launch: 13, electric: 3.2 }[id] ?? 6; return [['Top speed', top / 13, `${Math.round(top * 3.6)} km/h`], ['Length', (HULLS[id as keyof typeof HULLS].length * 2) / 19, `${(HULLS[id as keyof typeof HULLS].length * 2).toFixed(1)} m`]]; }
  if (v.mode === 'helicopter') { const b = v.body, top = AIR_RIDE.twin.body; return [['Top speed', b.maxSpeed / top.maxSpeed, `${Math.round(b.maxSpeed * 3.6)} km/h`], ['Length', b.length / top.length, `${b.length.toFixed(1)} m`]]; }
  const all = ITEMS.filter((i) => i.mode === v.mode).map((i) => vehicle(i.id)!.body), b = v.body, most = (f: (q: typeof b) => number) => f(b) / Math.max(...all.map(f));
  return [['Top speed', most((q) => q.maxSpeed), `${Math.round(b.maxSpeed * 3.6)} km/h`], ['Pull', most((q) => q.accel), `${b.accel.toFixed(1)} m/s²`], ['Brakes', most((q) => q.brake), `${b.brake.toFixed(1)} m/s²`], ['Grip', most((q) => q.grip), `${b.grip.toFixed(1)} m/s²`]];
}

export function Garage({ game }: { game: Game }) {
  const { save } = game, [id, setId] = useState(() => save.ride[game.engine.travel.mode?.id ?? save.at.mode] ?? 'city'), it = item.get(id) ?? item.get('city')!, [shelf, setShelf] = useState<Shelf>(it.shelf), stage = useRef<Stage | null>(null);
  const own = !!save.vehicles[it.id], paints = it.id in GARAGE ? GARAGE[it.id as VehicleId].colours : [], colour = save.paint[it.id] ?? paints[0]?.hex, [try_, setTry] = useState<string | null>(null), rides = save.ride[it.mode] === it.id;
  useEffect(() => { const s = (stage.current = new Stage(game.canvas)); game.stage(s); return () => { game.stage(null); s.dispose(); }; }, [game]);
  useEffect(() => { stage.current?.show(it.id, try_ ?? colour); }, [it.id, colour, try_]);
  const coat = COATS.find((c) => c.hex === (try_ ?? colour)), named = paints.find((p) => p.hex === (try_ ?? colour))?.name ?? coat?.name, shut = coat && !met(save, coat.need);
  const take = (next: string) => { setId(next); setTry(null); };
  const paint = (hex: string, ok: boolean) => { if (own && ok) { setTry(null); game.paint(it.id, hex); } else setTry(hex); };
  const way = RIDES.find((m) => m.id === it.mode)!;
  return (
    <section className="g-garage">
      <div className="g-turn" aria-label="Drag to turn it, scroll to come closer" role="img" />
      <div className="g-plate"><span className={`tier t${it.tier}`}>{TIERS[it.tier]}</span><h2>{it.name}</h2><p>{it.note}</p></div>
      <div className="g-shelf">
        <nav aria-label="Kinds">{(Object.keys(SHELVES) as Shelf[]).map((k) => { const all = ITEMS.filter((i) => i.shelf === k); return <button key={k} aria-current={shelf === k} onClick={() => { setShelf(k); take((all.find((i) => save.ride[i.mode] === i.id) ?? all[0]).id); }}>{SHELVES[k]} <small>{all.filter((i) => save.vehicles[i.id]).length}/{all.length}</small></button>; })}</nav>
        <ul>{ITEMS.filter((i) => i.shelf === shelf).map((i) => <li key={i.id}><button aria-current={i.id === it.id} className={save.vehicles[i.id] ? '' : 'shut'} onClick={() => take(i.id)}>{!save.vehicles[i.id] && <Glyph name="lock" size={16} />}{i.name}{save.ride[i.mode] === i.id && i.mode !== 'boat' && <Glyph name="check" size={16} />}</button></li>)}</ul>
      </div>
      <aside>
        <dl>{stats(it.id).map(([k, at, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd><i className="g-bar"><i style={{ width: `${at * 100}%` }} /></i></div>)}</dl>
        {paints.length > 0 && <>
          <h3>Paint<small>{named}</small></h3>
          <div className="g-paints" role="radiogroup" aria-label="Paint">
            {paints.map((p) => <button key={p.hex} role="radio" aria-checked={(try_ ?? colour) === p.hex} aria-label={p.name} title={p.name} onClick={() => paint(p.hex, true)}><i style={{ background: p.hex }} /></button>)}
            {COATS.map((c) => { const ok = met(save, c.need); return <button key={c.id} className="coat" role="radio" aria-checked={(try_ ?? colour) === c.hex} aria-label={ok ? c.name : `${c.name}. ${how(c.need)}`} title={ok ? c.name : how(c.need)} onClick={() => paint(c.hex, ok)}><i style={{ background: c.hex }}>{!ok && <Glyph name="lock" size={14} />}</i></button>; })}
          </div>
          {shut && <p className="why">{how(coat.need)} for this paint.</p>}
        </>}
        <footer>{!own ? <p className="why"><Glyph name="lock" size={18} />{how(it.need!)}</p>
          : it.mode === 'boat' ? <p className="why">The water decides which boat waits for you.</p>
            : rides ? <button className="g-go" onClick={() => void game.ride(it.mode)}>{{ car: 'Drive it', helicopter: 'Fly it' }[it.mode] ?? 'Ride it'}</button>
              : <button className="g-go" onClick={() => game.prefer(it.id)}>Use this {way.name.toLowerCase()}</button>}
        {!own && 'mission' in it.need! && <button className="g-go" onClick={() => { game.pick = (it.need as { mission: string }).mission; game.set('missions'); }}>See the mission</button>}</footer>
      </aside>
    </section>
  );
}
