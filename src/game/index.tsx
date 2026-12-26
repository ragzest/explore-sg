import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Index } from '../data/schema';
import type { Engine } from '../engine/Engine';
import type { TravelState } from '../travel/types';
import type { Experience } from '../ui/ModeSwitch';
import { Game, type Tab } from './Game';
import type { Ways } from './core/guide';
import { levelOf, titleOf, xpFor } from './core/progress';
import { Garage } from './ui/Garage';
import { Hud } from './ui/Hud';
import { Island } from './ui/Island';
import { Missions } from './ui/Missions';
import { Outcome } from './ui/Outcome';
import { Passport } from './ui/Passport';
import { Play } from './ui/Play';
import { Bar, Face } from './ui/parts';
import { Welcome } from './ui/Welcome';
import './ui/game.css';

const TABS: [Tab, string][] = [['play', 'Play'], ['missions', 'Missions'], ['island', 'Island'], ['garage', 'Garage'], ['passport', 'Passport']];
export interface GameProps { engine: Engine; /** Plans ways to the goals. */ ways: Ways; canvas: HTMLCanvasElement; index: Index; trip: TravelState | null; /** The switch between Explore, Map and Game. */ switcher: React.ReactNode; onExit(to: Experience): void; /** The address the game was opened with. It may carry a friend's ride. */ link?: string }

/** Everything Game Mode draws. It lives beside the map and takes nothing from it but the engine. */
export default function GameMode({ engine, ways, canvas, index, trip, switcher, onExit, link }: GameProps) {
  const [game, setGame] = useState<Game | null>(null);
  useEffect(() => {
    const g = new Game(engine, canvas, ways);
    void g.open(link).then(() => setGame(g));
    return () => { g.close(); };
    // The link counts only once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, canvas, ways]);
  return <div className="game">{game ? <Inside {...{ game, index, trip, switcher, onExit }} /> : null}</div>;
}

function Inside({ game, index, trip, switcher, onExit }: { game: Game } & Pick<GameProps, 'index' | 'trip' | 'switcher' | 'onExit'>) {
  useSyncExternalStore(game.subscribe, game.snapshot);
  // In time for this drawing, and once more for what follows from it
  game.trip = trip?.mode ? trip : null;
  const paused = trip?.paused, ref = useRef(game); ref.current = game;
  useEffect(() => { ref.current.menu(!!paused); }, [paused]);
  const t = game.engine.travel, { save, tab } = game;
  useEffect(() => {
    t.onAction = (a) => {
      if (a === 'map') { game.set('island'); t.setMenu(true); }
      else if (a === 'routes') { game.set('missions'); t.setMenu(true); }
      else if (a === 'photo') void game.photo();
    };
    return () => { t.onAction = undefined; };
  }, [game, t]);
  if (!save.met) return <Welcome game={game} leave={() => onExit('map')} />;
  if (game.result) return <Outcome game={game} />;
  if (trip?.mode && !trip.paused) return <Hud game={game} trip={trip} />;
  const level = levelOf(save.xp), low = xpFor(level), high = xpFor(level + 1);
  return (
    <div className={`hub ${tab === 'play' ? 'open' : tab === 'garage' ? 'show' : 'full'}`}>
      <header>
        {switcher}
        <nav aria-label="Game">{TABS.map(([id, name]) => <button key={id} aria-current={tab === id} onClick={() => game.set(id)}>{name}</button>)}</nav>
        <button className="chip" onClick={() => game.set('passport')} title={`${save.xp - low} of ${high - low} XP to level ${level + 1}`}>
          <span><b>{save.name}</b><small>Level {level}, {titleOf(level).toLowerCase()}</small><Bar at={(save.xp - low) / (high - low)} label={`Way to level ${level + 1}`} /></span><Face id={save.avatar} colour={save.colour} size={46} />
        </button>
      </header>
      {tab === 'play' && <Play game={game} />}
      {tab === 'missions' && <Missions game={game} />}
      {tab === 'island' && <Island game={game} index={index} />}
      {tab === 'garage' && <Garage game={game} />}
      {tab === 'passport' && <Passport game={game} />}
      {trip && !trip.mode && trip.note && <p className="g-say" role="alert">{trip.note}</p>}
      {!game.kept && <p className="g-say" role="alert">This browser does not let the game save. Your progress lasts until you close the page.</p>}
    </div>
  );
}
