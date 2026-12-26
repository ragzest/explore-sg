import { useState } from 'react';
import type { Game } from '../Game';
import { AVATARS, COLOURS, Face } from './parts';

/** The first page of the passport. */
export function Welcome({ game, leave, again }: { game: Game; leave(): void; /** Changing name or picture later. */ again?: boolean }) {
  const [name, setName] = useState(game.save.name), [avatar, setAvatar] = useState(game.save.avatar), [colour, setColour] = useState(game.save.colour);
  return (
    <div className="welcome">
      <form onSubmit={(e) => { e.preventDefault(); game.tell({ type: 'named', name, avatar, colour }); if (again) leave(); else game.changed(); }}>
        <h2>{again ? 'Your passport' : 'Welcome to Singapore. Here is your passport.'}</h2>
        {!again && <p>Every place you find gets a page in it. Everything stays on this device, and there is no account.</p>}
        <div className="who">
          <Face id={avatar} colour={colour} size={112} />
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="Your name" autoComplete="off" autoFocus /></label>
        </div>
        <div className="pick" role="radiogroup" aria-label="Picture">{Object.entries(AVATARS).map(([id, [n]]) => <button key={id} type="button" role="radio" aria-checked={avatar === id} aria-label={n} title={n} onClick={() => setAvatar(id)}><Face id={id} colour={avatar === id ? colour : '#e9e2cf'} size={56} /></button>)}</div>
        <div className="pick dots" role="radiogroup" aria-label="Colour">{COLOURS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={colour === c} aria-label={['Yellow', 'Pink', 'Mint', 'Blue', 'Violet', 'Orange'][i]} onClick={() => setColour(c)}><i style={{ background: c }} /></button>)}</div>
        <footer><button className="g-go">{again ? 'Save' : 'Start playing'}</button><button type="button" className="g-text" onClick={leave}>{again ? 'Cancel' : 'Back to the map'}</button></footer>
      </form>
    </div>
  );
}
