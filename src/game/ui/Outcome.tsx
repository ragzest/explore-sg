import { useEffect, useState } from 'react';
import { courseOf, MEDALS, medals } from '../core/missions';
import type { Game } from '../Game';
import { clock, Glyph, Snap } from './parts';
import { Challenge } from './Challenge';
import { suggest } from './Play';

/** How a mission went. */
export function Outcome({ game }: { game: Game }) {
  const { mission: m, secs, gains, medal, best, failed, run, foe } = game.result!, xp = gains.reduce((a, g) => a + g.xp, 0), [shown, setShown] = useState(0), c = courseOf(m), timed = m.goal.type === 'route' && m.goal.timed;
  useEffect(() => {
    const t0 = performance.now(); let id = 0;
    const step = (now: number) => { const t = Math.min(1, (now - t0) / 900); setShown(Math.round(xp * (1 - (1 - t) ** 3))); if (t < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [xp]);
  const on = game.trip?.mode === 'helicopter' ? 'Fly on' : 'Ride on', shots = m.goal.type === 'air' && m.goal.how === 'photo' ? game.result!.got : [];
  const more = gains.filter((g) => g.kind !== 'mission'), next = suggest(game.save), short = timed && medal < 3 ? medals(c!)[medal] : 0;
  return (
    <div className="outcome" role="dialog" aria-modal="true" aria-label={failed ? 'Mission not finished' : 'Mission finished'}>
      <section>
        <span className={`seal ${failed ? 'no' : medal ? `m${medal}` : ''}`}><Glyph name={failed ? 'close' : medal ? 'medal' : 'check'} size={58} /></span>
        <h1>{failed ? 'So close' : m.name}</h1>
        <p>{failed ?? (medal ? `${MEDALS[medal - 1]} medal in ${clock(secs)}` : timed ? `Finished in ${clock(secs)}, outside the medals` : c ? `Finished in ${clock(secs)}` : 'Mission finished')}{best && ', your best so far'}</p>
        {!failed && foe && !(foe.own && best) && <p>{secs < foe.secs ? `You beat ${foe.name} by ${clock(foe.secs - secs)}` : `${foe.name} was ${clock(secs - foe.secs)} faster`}</p>}
        {!failed && <p className="big">+{shown} XP</p>}
        {!failed && short > 0 && <p className="small">{MEDALS[medal]} needs {clock(short)}.</p>}
        {!failed && shots.length > 0 && <div className="prints">{shots.map((p) => <Snap key={p} id={p} n={game.snapshot()} icon="landmark" colour="#0f7265" />)}</div>}
        {more.length > 0 && <ul>{more.map((g) => <li key={g.kind + g.id}><Glyph name={{ badge: 'shield', level: 'star', task: 'check', place: 'pin', area: 'map', vehicle: 'car', mission: 'star' }[g.kind]} /><span><b>{g.title}</b><small>{g.text}</small></span>{g.xp > 0 && <em>+{g.xp}</em>}</li>)}</ul>}
        <footer>
          <button className="g-go" autoFocus onClick={() => (failed ? void game.start(m) : game.onward())}>{failed ? 'Try again' : on}</button>
          {failed ? <button className="g-go light" onClick={() => game.onward()}>{on}</button> : <button className="g-go light" onClick={() => void game.start(next)}>Next: {next.name}</button>}
          {!failed && run && <Challenge game={game} rival={{ mission: m.id, secs, run }} />}
          {!failed && c && <button className="g-text" onClick={() => void game.start(m)}>Play again</button>}
          <button className="g-text" onClick={() => { game.result = null; game.set('missions'); }}>All missions</button>
        </footer>
      </section>
    </div>
  );
}
