import { useState } from 'react';
import { BADGES } from '../core/badges';
import { foundOf, island, metres, totalOf } from '../core/count';
import { KINDS, ORDER, PLACES, type Kind } from '../core/data';
import { levelOf, titleOf, xpFor } from '../core/progress';
import type { Game } from '../Game';
import { Bar, Face, far, Glyph, Snap } from './parts';
import { Records } from './Records';
import { Welcome } from './Welcome';

const TIER = ['', 'Bronze', 'Silver', 'Gold'];
export function Passport({ game }: { game: Game }) {
  const { save } = game, [kind, setKind] = useState<Kind>('landmark'), [part, setPart] = useState<'stamps' | 'badges' | 'records' | 'log'>('stamps'), [edit, setEdit] = useState(false), [sure, setSure] = useState(false);
  const level = levelOf(save.xp), low = xpFor(level), high = xpFor(level + 1), list = PLACES.filter((p) => p.kind === kind).sort((a, b) => (save.found[b.id] ?? 0) - (save.found[a.id] ?? 0));
  const stats: [string, string][] = [
    ['Distance', far(metres(save))], ['Island found', `${(island(save) * 100).toFixed(1)}%`], ['Neighbourhoods', `${foundOf(save, 'neighbourhood')} of ${totalOf('neighbourhood')}`], ['Landmarks', `${foundOf(save, 'landmark')} of ${totalOf('landmark')}`],
    ['Missions', String(Object.keys(save.missions).length)], ['Longest clean trip', far(save.cleanest)],
  ];
  if (edit) return <Welcome game={game} again leave={() => setEdit(false)} />;
  return (
    <section className="passport">
      <aside>
        <Face id={save.avatar} colour={save.colour} size={132} />
        <h2>{save.name}</h2>
        <p>Level {level}. {titleOf(level)}</p>
        <Bar at={(save.xp - low) / (high - low)} label={`Way to level ${level + 1}`} />
        <p className="small">{(high - save.xp).toLocaleString('en-SG')} XP to level {level + 1}</p>
        <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <p className="small">In Singapore since {new Date(save.since).toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric' })}. Saved on this device only.</p>
        <button className="g-text" onClick={() => setEdit(true)}>Change name or picture</button>
        {sure ? <p className="sure">This removes everything you found and won. <button className="g-text" onClick={() => { void game.reset(); }}>Remove it all</button><button className="g-text" onClick={() => setSure(false)}>Keep it</button></p> : <button className="g-text" onClick={() => setSure(true)}>Start over</button>}
      </aside>
      <div className="pages">
        <nav aria-label="Pages">{([['stamps', 'Places'], ['badges', 'Badges'], ['records', 'Records'], ['log', 'Diary']] as const).map(([k, n]) => <button key={k} aria-current={part === k} onClick={() => setPart(k)}>{n}</button>)}</nav>
        {part === 'stamps' && <>
          <div className="filter" role="radiogroup" aria-label="Kind">{ORDER.map((k) => <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}><i style={{ background: KINDS[k].colour }} />{KINDS[k].many} <small>{foundOf(save, k)}/{totalOf(k)}</small></button>)}</div>
          <ul className="stamps">{list.map((p) => { const at = save.found[p.id]; return (
            <li key={p.id} className={at ? 'stamp' : 'stamp blank'}>
              {at ? <Snap id={p.id} icon={p.kind} colour={KINDS[p.kind].colour} /> : <span className="snap"><Glyph name={p.kind} size={30} /></span>}
              <b>{p.kind === 'hidden' && !at ? 'Hidden' : p.name}</b>
              <small>{at ? p.note ?? p.area : p.clue ?? p.area}</small>
            </li>); })}</ul>
        </>}
        {part === 'badges' && <ul className="badges">{[...BADGES].sort((a, b) => +!!save.badges[b.id] - +!!save.badges[a.id]).map((b) => { const got = save.badges[b.id], have = Math.min(b.need, b.have(save)); return (
          <li key={b.id} className={got ? `t${b.tier}` : 'blank'}><span className="tile" title={TIER[b.tier]}><Glyph name={b.icon} size={30} /></span><div><b>{b.name}</b><p>{b.text}</p>{!got && <><Bar at={have / b.need} label={b.name} /><small>{Number.isInteger(have) ? have : have.toFixed(1)} of {b.need}, +{b.xp} XP</small></>}</div></li>); })}</ul>}
        {part === 'records' && <Records game={game} />}
        {part === 'log' && <ul className="log">{save.log.map((l, i) => <li key={i}><span>{l.text}</span><b>{l.xp ? `+${l.xp} XP` : ''}</b><small>{new Date(l.at).toLocaleString('en-SG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></li>)}{!save.log.length && <li>Nothing yet. Your first ride writes the first line.</li>}</ul>}
      </div>
    </section>
  );
}
