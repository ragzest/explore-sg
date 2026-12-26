import { useState } from 'react';
import { link, type Rival } from '../core/ghost';
import type { Game } from '../Game';

/** Makes a link that lets a friend race this ride. The ride and the player's name and picture are inside the link itself. */
export function Challenge({ game, rival }: { game: Game; rival: Pick<Rival, 'mission' | 'secs' | 'run'> }) {
  const [said, say] = useState('');
  const send = async () => {
    const { name, avatar, colour } = game.save, url = `${location.origin}${location.pathname}${link({ ...rival, name, avatar, colour })}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Race me through Singapore', url }); return; }
      await navigator.clipboard.writeText(url); say('Link copied. It carries your name and this ride.');
    } catch (e) { if ((e as Error).name !== 'AbortError') say('The link could not be copied here.'); }
  };
  return <button className="g-text" onClick={() => void send()} aria-live="polite">{said || 'Challenge a friend'}</button>;
}
