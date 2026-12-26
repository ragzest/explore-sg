import { MEDALS, medals, MISSIONS } from '../core/missions';
import { course } from '../core/data';
import type { Game } from '../Game';
import { clock, far, Glyph } from './parts';

/** The player's own best, in place of a table of other people. */
export function Records({ game }: { game: Game }) {
  const { save } = game, runs = MISSIONS.filter((m) => m.goal.type === 'route').map((m) => ({ m, c: course.get((m.goal as { course: string }).course)!, r: save.missions[m.id] })).sort((a, b) => +!!b.r - +!!a.r);
  const won = [1, 2, 3].map((k) => Object.values(save.missions).filter((r) => r.medal === k).length), ways = [['bicycle', 'Bicycle'], ['scooter', 'Scooter'], ['car', 'Car'], ['boat', 'Boat'], ['helicopter', 'Helicopter']] as const;
  return (
    <div className="records">
      <ul className="tally">{[3, 2, 1].map((k) => <li key={k}><span className={`medal m${k}`}><Glyph name="medal" size={20} /></span><b>{won[k - 1]}</b>{MEDALS[k - 1]}</li>)}{ways.map(([id, n]) => <li key={id}><Glyph name={id} /><b>{far(save.metres[id] ?? 0)}</b>{n}</li>)}</ul>
      <table><thead><tr><th>Route</th><th>Length</th><th>Your best</th><th>Average</th><th>Next medal</th></tr></thead>
        <tbody>{runs.map(({ m, c, r }) => { const timed = m.goal.type === 'route' && m.goal.timed, have = r?.medal ?? 0, best = r?.best; return (
          <tr key={m.id} className={r ? '' : 'none'}><th><button onClick={() => { game.pick = m.id; game.set('missions'); }}>{m.name}</button></th><td>{far(c.m)}</td><td>{best ? <>{have > 0 && <span className={`medal m${have}`} title={MEDALS[have - 1]}><Glyph name="medal" size={14} /></span>}<b>{clock(best)}</b></> : 'Not yet'}</td><td>{best ? `${((c.m / best) * 3.6).toFixed(1)} km/h` : ''}</td><td>{!timed ? 'No clock' : have < 3 ? `${MEDALS[have]}, ${clock(medals(c)[have])}` : 'All won'}</td></tr>); })}</tbody></table>
    </div>
  );
}
