import { useEffect, useState } from 'react';
import { KINDS, around } from '../core/data';
import { currentTasks, left, theme, weekly } from '../core/daily';
import { streak } from '../core/count';
import { CATEGORIES, inSeason, mission, MISSIONS, steps, type Mission } from '../core/missions';
import { locked, type Save } from '../core/progress';
import { progress } from '../core/session';
import { RIDES, type Game } from '../Game';
import { Bar, clock, Face, Glyph, Heat } from './parts';

/** The next thing worth doing: something in season, then the easiest one that is still new. */
export function suggest(s: Save, now = Date.now()): Mission {
  const open = MISSIONS.filter((m) => !s.missions[m.id] && inSeason(m, now) && !locked(s, m));
  return (s.missions.first ? open.find((m) => m.season) : undefined) ?? [...open].sort((a, b) => a.level - b.level)[0] ?? MISSIONS[0];
}
const until = (ms: number) => { const h = ms / 3600e3; return h > 47 ? `${Math.round(h / 24)} days left` : h >= 1 ? `${Math.floor(h)} h left` : `${Math.max(1, Math.round(h * 60))} min left`; };

export function Play({ game }: { game: Game }) {
  const { save, rival } = game, t = game.engine.travel, riding = t.active, [mode, setMode] = useState(t.mode?.id ?? save.at.mode), [now, setNow] = useState(Date.now);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  const active = save.active && mission.get(save.active.id), next = suggest(save, now), tasks = currentTasks(now), days = streak(save, now), event = theme(now), race = weekly(now), mine = save.missions[race.id]?.best;
  const here = riding ? t.pose : save.at, near = around(here.x, here.y, 3000).filter(({ p }) => !save.found[p.id] && p.kind !== 'hidden')[0];
  const verb = { car: 'Drive', boat: 'Sail', helicopter: 'Fly' }[mode] ?? 'Ride';
  const Task = ({ weekly }: { weekly: boolean }) => <>{tasks.filter((q) => q.weekly === weekly).map((q) => { const have = Math.min(q.need, q.have(save)), done = !!save.tasks[q.key]; return (
    <li key={q.key} className={done ? 'done' : ''}><span>{q.name}</span><b>{done ? <Glyph name="check" size={18} /> : `+${q.xp}`}</b><Bar at={have / q.need} label={q.name} /><small>{done ? 'Done' : `${q.unit ? have.toFixed(1) : Math.floor(have)} of ${q.need}${q.unit ? ' km' : ''}`}</small></li>); })}</>;
  return (
    <div className="play">
      <section className="today" aria-label="Challenges">
        <p className="theme"><Glyph name={event.icon} size={26} /><span><b>{event.name}</b><small>{event.note}</small></span></p>
        <h3>Today<small>{until(left(now, false))}</small></h3>
        <ul><Task weekly={false} /></ul>
        <h3>This week<small>{until(left(now, true))}</small></h3>
        <ul><Task weekly /></ul>
        <button className="race" onClick={() => { game.pick = race.id; game.set('missions'); }}><Glyph name="flag" /><span><b>Route of the week</b><small>{race.name}{mine ? `, your best ${clock(mine)}` : ''}</small></span></button>
        {days > 1 && <p className="streak"><Glyph name="flame" /> {days} days in a row</p>}
      </section>
      <section className="next">
        {rival ? <>
          <p className="kind">A challenge from {rival.name}</p>
          <h1>{mission.get(rival.mission)!.name}</h1>
          <p className="versus"><Face id={rival.avatar} colour={rival.colour} size={64} /><span>{rival.name} took <b>{clock(rival.secs)}</b> and rides along as a ghost. Can you be faster?{active ? ` This ends your mission “${active.name}”.` : ''}</span></p>
          <div className="acts"><button className="g-go" autoFocus onClick={() => void game.start(mission.get(rival.mission)!, rival)}>Race {rival.name}</button><button className="g-text" onClick={() => { game.rival = null; game.changed(); }}>Not now</button></div>
        </> : active ? <>
          <p className="kind">Mission under way</p>
          <h1>{active.name}</h1>
          <p>{active.brief}</p>
          <Bar at={progress(save.active!) / steps(active)} label="Mission progress" />
          <div className="acts"><button className="g-go" autoFocus onClick={() => void game.resume()}>Carry on</button><button className="g-text" onClick={() => game.drop()}>Give up this mission</button></div>
        </> : <>
          <p className="kind">{next.season ? 'Only at this time of year' : save.missions.first ? 'Next mission' : 'Your first mission'}</p>
          <h1>{next.name}</h1>
          <p>{next.brief}</p>
          <p className="facts"><span><Glyph name={next.modes[0]} size={18} />{CATEGORIES[next.cat].name}</span><Heat level={next.level} /><span className="xp">+{next.xp} XP</span></p>
          <div className="acts"><button className="g-go" autoFocus={!riding} onClick={() => void game.start(next)}>Start mission</button><button className="g-text" onClick={() => game.set('missions')}>All missions</button></div>
        </>}
      </section>
      <section className="free">
        <div className="g-ways" role="radiogroup" aria-label="Go by">{RIDES.map((m) => <button key={m.id} role="radio" aria-checked={m.id === mode} onClick={() => setMode(m.id)}><Glyph name={m.id} size={24} /><span>{m.id === 'scooter' ? 'Scooter' : m.name}</span></button>)}</div>
        <button className="g-go light" autoFocus={riding && !active} onClick={() => void game.ride(mode)}>{riding && t.mode?.id === mode ? `${verb} on` : `${verb} freely`}</button>
        {near && <p>{near.p.name} is {near.d < 950 ? `${Math.round(near.d / 50) * 50} m` : `${(near.d / 1000).toFixed(1)} km`} away. <b style={{ color: KINDS[near.p.kind].colour }}>{KINDS[near.p.kind].one}, new to you</b></p>}
        {riding && <button className="g-text" onClick={() => game.rest()}>Park and look around</button>}
      </section>
    </div>
  );
}
