import { useEffect, useState } from 'react';
import { spot } from '../core/air';
import { place } from '../core/data';
import { CATEGORIES, courseOf, inSeason, MEDALS, medals, mission, MISSIONS, steps, type Category, type Mission } from '../core/missions';
import { prize } from '../core/garage';
import { locked, type Save } from '../core/progress';
import { progress } from '../core/session';
import type { Game } from '../Game';
import { clock, far, Glyph, Heat, Shape, Snap } from './parts';
import { Challenge } from './Challenge';
import { suggest } from './Play';

const LEVEL = ['Easy', 'Medium', 'Hard'], ICON: Record<Category, string> = { explore: 'explore', drive: 'car', cycle: 'bicycle', water: 'boat', air: 'helicopter', special: 'sparkle' };
const day = (d: string) => new Date(`2024-${d}T00:00:00Z`).toLocaleDateString('en-SG', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** What to do, in one line each. */
function objectives(m: Mission): string[] {
  const g = m.goal, c = courseOf(m);
  if (g.type === 'visit') return [g.n ? `Visit any ${g.n} of ${g.places.length} places` : `Visit all ${g.places.length} places`];
  if (g.type === 'find') return [`Find ${g.n} ${g.kind === 'hidden' ? 'hidden places' : g.kind === 'neighbourhood' ? 'neighbourhoods' : g.kind === 'park' ? 'parks' : 'places'} that are new to you`];
  if (g.type === 'air') return g.how === 'photo' ? [`Take the picture of ${steps(m)} of ${g.places.length} landmarks`, 'The camera button lights up when one is in the frame'] : g.how === 'land' ? [`Land at all ${steps(m)} places`] : g.secret ? [`Find any ${steps(m)} of ${g.places.length} by their clues`, 'Stay below 400 m, or you will not see them'] : [`Fly past all ${steps(m)} places, below 400 m`];
  if (g.type === 'ride') return [`Travel ${far(g.m)}`];
  return [`Pass all ${steps(m)} gates in order`, ...(g.clean ? ['Do not bump into anything'] : []), ...(g.timed ? [`Arrive within ${clock(medals(c!)[0])} for a medal`] : [])];
}
const Mark = ({ s, m }: { s: Save; m: Mission }) => { const r = s.missions[m.id]; return r?.medal ? <span className={`medal m${r.medal}`} title={MEDALS[r.medal - 1]}><Glyph name="medal" size={18} /></span> : r ? <span className="medal ok" title="Done"><Glyph name="check" size={16} /></span> : null; };

export function Missions({ game }: { game: Game }) {
  const { save } = game, [id, setId] = useState(() => game.pick || (save.active?.id ?? suggest(save).id)), m = mission.get(id)!, [cat, setCat] = useState<Category>(m.cat), [sheet, setSheet] = useState(false);
  useEffect(() => { game.pick = ''; }, [game]);
  const list = MISSIONS.filter((q) => q.cat === cat).sort((a, b) => +inSeason(b) - +inSeason(a)), c = courseOf(m), was = save.missions[m.id], shut = locked(save, m), out = !inSeason(m), on = save.active?.id === m.id, g = m.goal;
  const take = (k: Category) => { setCat(k); const first = MISSIONS.filter((q) => q.cat === k); setId((first.find((q) => !save.missions[q.id] && inSeason(q) && !locked(save, q)) ?? first[0]).id); setSheet(false); };
  return (
    <section className={`missions ${sheet ? 'sheet' : ''}`}>
      <nav aria-label="Kinds of missions">{(Object.keys(CATEGORIES) as Category[]).map((k) => { const all = MISSIONS.filter((q) => q.cat === k); return <button key={k} aria-current={cat === k} onClick={() => take(k)}><Glyph name={ICON[k]} size={22} /><span>{CATEGORIES[k].name}<small>{all.filter((q) => save.missions[q.id]).length} of {all.length}</small></span></button>; })}</nav>
      <div className="list">
        <p>{CATEGORIES[cat].note}</p>
        <ul>{list.map((q) => { const k = courseOf(q), no = locked(save, q) || !inSeason(q); return (
          <li key={q.id}><button aria-current={q.id === id} className={no ? 'shut' : ''} onClick={() => { setId(q.id); setSheet(true); }}>
            <span className="pic">{k ? <Shape c={k} w={86} h={62} /> : <Glyph name={no ? 'lock' : q.goal.type === 'visit' ? 'pin' : q.goal.type === 'air' ? 'helicopter' : 'explore'} size={28} />}</span>
            <span className="what"><b>{q.name}</b><small>{k ? far(k.m) : `${steps(q)} ${q.goal.type === 'air' && q.goal.how === 'photo' ? 'pictures' : q.goal.type === 'air' && q.goal.how === 'land' ? 'landings' : 'places'}`}<Heat level={q.level} /></small></span><Mark s={save} m={q} />
          </button></li>); })}</ul>
      </div>
      <article key={m.id}>
        <button className="g-back phone" onClick={() => setSheet(false)}><Glyph name="back" size={18} />Missions</button>
        {c ? <Shape c={c} w={420} h={170} /> : <div className="hero"><Glyph name={ICON[m.cat]} size={76} /></div>}
        <h2>{m.name}</h2>
        <p className="lead">{m.brief}</p>
        <dl>
          <div><dt>Difficulty</dt><dd><Heat level={m.level} /> {LEVEL[m.level - 1]}</dd></div>
          <div><dt>Go by</dt><dd>{m.modes.map((k) => ({ bicycle: 'Bicycle', scooter: 'Scooter', car: 'Car', boat: 'Boat', helicopter: 'Helicopter' })[k]).join(', ')}</dd></div>
          {c && <div><dt>Length</dt><dd>{far(c.m)}</dd></div>}
          <div><dt>Starts</dt><dd>{c ? 'At the first gate' : m.start ? 'Near the first places' : 'Where you are'}</dd></div>
          <div><dt>Reward</dt><dd className="xp">{was ? `+${Math.round(m.xp * 0.1)} XP to play again` : `+${m.xp} XP`}{!was && prize(m.id) && ` and the ${prize(m.id)!.name}`}</dd></div>
          {m.season && <div><dt>Runs</dt><dd>{day(m.season[0])} to {day(m.season[1])}</dd></div>}
        </dl>
        <h3>Objectives</h3>
        <ul className="todo">{objectives(m).map((o) => <li key={o}>{o}</li>)}</ul>
        {g.type === 'visit' && <ul className="stops">{g.places.map((p) => <li key={p} className={(on && save.active!.got.includes(p)) || was ? 'got' : ''}>{place.get(p)!.name}</li>)}</ul>}
        {g.type === 'air' && (g.how === 'photo' ? <div className="prints">{g.places.map((p) => <figure key={p}><Snap id={p} icon="landmark" colour="#0f7265" /><figcaption>{spot.get(p)!.name}</figcaption></figure>)}</div>
          : <ul className="stops">{g.places.map((p) => { const done = (on && save.active!.got.includes(p)) || (was && !g.secret); return <li key={p} className={done ? 'got' : ''}>{g.secret && !done ? spot.get(p)!.clue : spot.get(p)!.name}</li>; })}</ul>)}
        {g.type === 'route' && g.timed && <ul className="times">{medals(c!).map((s, i) => <li key={s} className={(was?.medal ?? 0) > i ? 'got' : ''}><span className={`medal m${i + 1}`}><Glyph name="medal" size={20} /></span>{MEDALS[i]}<b>{clock(s)}</b></li>)}</ul>}
        {was?.best !== undefined && c && <p className="best">Your best: <b>{clock(was.best)}</b>{was.run && <Challenge game={game} rival={{ mission: m.id, secs: was.best, run: was.run }} />}</p>}
        <footer>
          {shut || out ? <p className="why"><Glyph name="lock" size={18} />{shut || `Opens on ${day(m.season![0])}`}</p>
            : on ? <><button className="g-go" onClick={() => void game.resume()}>Carry on, {progress(save.active!)} of {steps(m)}</button><button className="g-text" onClick={() => game.drop()}>Give up</button></>
              : <><button className="g-go" onClick={() => void game.start(m)}>{was ? 'Play again' : 'Start mission'}</button>{save.active && <p className="why">This ends “{mission.get(save.active.id)!.name}”.</p>}</>}
        </footer>
      </article>
    </section>
  );
}
