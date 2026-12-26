import { useEffect, useRef, useState } from 'react';
import { VIEWS, type TravelState } from '../../travel/types';
import { AirHud } from '../../ui/AirHud';
import { Icon } from '../../ui/icons';
import { courseOf, medals, MEDALS, mission } from '../core/missions';
import { KINDS, place } from '../core/data';
import { ROUND, type Game } from '../Game';
import { Bar, clock, Face, far, Glyph } from './parts';

function Radar({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0, next = 0;
    const draw = (now: number) => {
      id = requestAnimationFrame(draw);
      if (now < next || !ref.current || !game.engine.travel.active) return;
      next = now + 66;
      const t = game.engine.travel, reach = t.mode && t.mode.body.maxSpeed > 12 ? 300 : 210;
      t.where.line = game.way;
      t.where.draw(ref.current, 132, t.pose, reach, game.hour > 19.4);
      game.radar(ref.current.getContext('2d')!, 132, reach);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [game]);
  return <canvas ref={ref} className="radar" aria-hidden />;
}

export function Hud({ game, trip }: { game: Game; trip: TravelState }) {
  const t = game.engine.travel, { live, save } = game, m = save.active ? mission.get(save.active.id) : undefined, c = m && courseOf(m), coarse = matchMedia('(pointer: coarse)').matches;
  const [tick, setTick] = useState(''), [help, setHelp] = useState(true);
  useEffect(() => { const i = setTimeout(() => setHelp(false), 12000); return () => clearTimeout(i); }, []);
  // What was reached stays for a moment
  useEffect(() => { if (!live.tick) return; setTick(live.tick); const i = setTimeout(() => { setTick(''); game.live = { ...game.live, tick: undefined }; }, 2200); return () => clearTimeout(i); }, [live.tick, game]);
  const gain = game.gains[0], foe = m && c ? game.foe : null, mug = useRef<HTMLSpanElement>(null);
  useEffect(() => { const s = mug.current?.querySelector('svg'); if (foe && s) game.face(s); }, [foe, game]);
  useEffect(() => { if (!gain) return; const i = setTimeout(() => game.heardGain(gain.key), game.gains.length > 2 ? 2200 : 3800); return () => clearTimeout(i); }, [gain, game]);
  const hold = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); t.pad(k, true); },
    onPointerUp: () => t.pad(k, false), onPointerCancel: () => t.pad(k, false), onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const tool = (icon: string, label: string, key: string, act: () => void) => <button aria-label={label} title={`${label} (${key})`} onClick={(e) => { e.currentTarget.blur(); act(); }}><Icon name={icon} /></button>;
  const goals = c && m!.goal.type === 'route' && m!.goal.timed ? medals(c) : null, pace = goals ? goals.filter((s) => live.secs <= s).length : 0;
  const message = trip.warning ?? trip.note, over = trip.limit && trip.mode === 'car' && trip.speed > trip.limit * 1.08, off = m && !m.modes.includes(trip.mode), g = live.target;
  return (
    <div className={`hud ${trip.air ? 'air' : ''}`}>
      {trip.air && <AirHud engine={game.engine} state={trip} coarse={coarse} captions={!m} />}
      <div className="where"><Radar game={game} /><div><strong>{trip.name ?? 'Singapore'}</strong><span>{trip.area}</span></div></div>
      {m && <section className="task" aria-label="Mission">
        <h3>{m.name}</h3>
        {live.count && <><Bar at={live.count[0] / live.count[1]} label="Mission progress" /><p>{c ? `Gate ${live.count[0]} of ${live.count[1]}` : `${live.count[0]} of ${live.count[1]} ${m.goal.type === 'air' && m.goal.how === 'photo' ? 'pictures' : m.goal.type === 'air' && m.goal.how === 'land' ? 'landings' : 'places'}`}{c && <b>{clock(live.secs)}</b>}</p></>}
        {foe && <p className="pace foe"><span ref={mug}><Face id={foe.avatar} colour={foe.colour} size={26} /></span>{foe.name}{live.gap !== undefined && Math.abs(live.gap) >= 1 && <b className={live.gap > 0 ? 'late' : 'fore'}>{`${live.gap > 0 ? '+' : '−'}${clock(Math.abs(live.gap))}`}</b>}</p>}
        {goals && <p className="pace">{pace ? <><span className={`medal m${pace}`}><Glyph name="medal" size={16} /></span>{MEDALS[pace - 1]} until {clock(goals[pace - 1])}</> : 'Outside the medals, still worth finishing'}</p>}
        {m.goal.type === 'route' && m.goal.clean && <p className="pace"><Glyph name="shield" size={16} />Bump into nothing</p>}
        {off && <p className="pace">Counts only by {m.modes.join(' or ')}</p>}
        {live.clues && live.clues.length > 0 && <ul className="clues">{live.clues.slice(0, 3).map((q) => <li key={q}>{q}</li>)}</ul>}
      </section>}
      {live.frame !== undefined && <div className={`finder ${live.frame ? 'on' : ''}`}><button onClick={(e) => { e.currentTarget.blur(); void game.photo(); }} disabled={!live.frame}><Icon name="camera" size={20} />{live.frame ? <>Take the picture of {live.frame}{!coarse && <kbd className="key">F</kbd>}</> : 'Bring one of them into the frame'}</button></div>}
      {g && <div className="aim" aria-live="off"><svg width="34" height="34" viewBox="-12 -12 24 24" style={{ transform: `rotate(${g.turn}rad)` }} aria-hidden><path d="M0-10 7 8 0 4-7 8Z" /></svg><span><b>{g.name}</b>{Math.abs(g.turn) > ROUND ? `Turn round to the ${g.turn > 0 ? 'right' : 'left'}` : far(g.d)}</span></div>}
      {!g && live.warm > 0 && <div className={`aim warm w${live.warm}`}><Glyph name="hidden" size={26} /><span><b>{['Something is hidden near here', 'You are getting warm', 'It is very close'][live.warm - 1]}</b></span></div>}
      {tick && <p className="tick" key={tick}>{tick}</p>}
      {gain && <div className={`gain k-${gain.kind}`} key={gain.key} role="status" style={gain.kind === 'place' ? ({ '--c': KINDS[place.get(gain.id)!.kind].colour } as React.CSSProperties) : undefined}>
        <span className="ico"><Glyph name={gain.kind === 'place' ? place.get(gain.id)!.kind : { area: 'map', level: 'star', badge: 'shield', task: 'check', vehicle: 'car', mission: 'medal' }[gain.kind]} size={30} /></span>
        <div><small>{{ place: gain.kind === 'place' ? `${KINDS[place.get(gain.id)!.kind].one} found` : '', area: 'Area complete', level: 'Level up', badge: 'New badge', task: 'Challenge', vehicle: 'Unlocked', mission: 'Mission' }[gain.kind]}</small><b>{gain.title}</b><p>{gain.text}</p></div>{gain.xp > 0 && <em>+{gain.xp}</em>}
      </div>}
      {message && <p className={`g-say ${trip.warning ? 'warn' : ''}`} role="status">{message}</p>}
      <div className="g-tools" role="group" aria-label="Controls">
        {tool('menu', 'Game menu', 'Esc', () => { game.set('play'); t.setMenu(true); })}
        {tool('map', 'Island map', 'M', () => { game.set('island'); t.setMenu(true); })}
        {tool('eye', 'Camera', 'C', () => t.setView(VIEWS[(VIEWS.indexOf(trip.view) + 1) % VIEWS.length]))}
        {tool(trip.sound ? 'sound' : 'mute', trip.sound ? 'Turn sound off' : 'Turn sound on', 'N', () => t.setSound(!trip.sound))}
      </div>
      {!trip.air && <div className={`g-speed ${over ? 'over' : ''}`}><b>{Math.round(trip.speed * 3.6)}</b> km/h{trip.limit ? <small>limit {Math.round(trip.limit * 3.6)}</small> : null}</div>}
      {!coarse && help && trip.air && <p className="g-keys"><kbd className="key">W</kbd><kbd className="key">S</kbd> forward, back <kbd className="key">A</kbd><kbd className="key">D</kbd> turn <kbd className="key">Space</kbd> up <kbd className="key">Shift</kbd> down</p>}
      {!coarse && help && !trip.air && <p className="g-keys"><kbd className="key">W</kbd> go <kbd className="key">A</kbd><kbd className="key">D</kbd> steer <kbd className="key">S</kbd> brake <kbd className="key">R</kbd> back on the road</p>}
      {coarse && !trip.air && <div className="g-pads">
        <div><button aria-label="Steer left" {...hold('left')}><Icon name="left" size={26} /></button><button aria-label="Steer right" {...hold('right')}><Icon name="right" size={26} /></button></div>
        <div><button aria-label="Brake" {...hold('down')}><Icon name="down" size={26} /></button><button aria-label="Go" {...hold('up')}><Icon name="up" size={26} /></button></div>
      </div>}
    </div>
  );
}
