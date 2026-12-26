/** The three ways to enjoy the city. */
export type Experience = 'explore' | 'map' | 'game';
const ALL: [Experience, string, string, string][] = [
  ['explore', 'Explore', 'Travel through the streets at your own pace', 'M12 3.5a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17Zm3.800 4.700-2.300 5.300-5.300 2.300 2.300-5.300 5.300-2.300Z'],
  ['map', 'Map', 'Look over the whole island from above', 'M4 19V8l5-3 6 3 5-3v11l-5 3-6-3-5 3Zm5-14v11m6-8v11'],
  ['game', 'Game', 'Missions, discoveries and rewards', 'M12 3.500l2.500 5.300 5.800.7-4.300 4 1.100 5.800L12 16.400l-5.100 2.900L8 13.500l-4.300-4 5.800-.7L12 3.500Z'],
];

export function ModeSwitch({ now, pick, busy }: { now: Experience; pick(e: Experience): void; busy?: boolean }) {
  return (
    <nav className="switcher" aria-label="Explore, Map or Game">
      {ALL.map(([id, name, note, d]) => (
        <button key={id} data-way={id} aria-current={now === id} title={note} disabled={busy} onClick={(e) => { e.currentTarget.blur(); if (id !== now) pick(id); }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>{name}
        </button>
      ))}
    </nav>
  );
}
