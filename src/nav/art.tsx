import type { Kind } from './turns';

const UP = 'M12 20V4M6 10l6-6 6 6', SIDE = 'M18 20v-7a4 4 0 0 0-4-4H4M9 4 4 9l5 5', SLIGHT = 'M16 20v-6L7 5M7 12V5h7', BACK = 'M17 20V9A5 5 0 0 0 7 9v8M3 13l4 4 4-4';
const SIGNS: Record<Kind, [string, boolean?]> = {
  start: [UP], on: [UP], left: [SIDE], right: [SIDE, true], 'slight-left': [SLIGHT], 'slight-right': [SLIGHT, true], 'keep-left': [SLIGHT], 'keep-right': [SLIGHT, true], exit: [SLIGHT],
  // Traffic keeps left, so one turns round to the right
  back: [BACK, true], merge: ['M12 20V4M6 10l6-6 6 6M5 20c0-4 7-4 7-8'], roundabout: ['M12 21v-4M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM15.500 8.500 20 4M15.500 4H20v4.500'],
  arrive: ['M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11ZM12 7.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5Z'],
};
export function TurnSign({ kind, size = 34 }: { kind: Kind; size?: number }) {
  const [d, flip] = SIGNS[kind];
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden><path d={d} /></svg>;
}

/** Side view: the body, its windows, the wheels (middle x, radius) and what only this one has. 200 wide, the road at 70. */
const CARS: Record<string, { body: string; glass: string; wheels: [number, number, number]; line?: string; sign?: 'taxi' | 'bar'; grille?: boolean; rails?: boolean }> = {
  sedan: { body: 'M14 58c-3-10 0-17 8-19l28-5c14-11 25-15 46-15 20 0 32 4 46 15l32 5c10 2 13 9 11 19Z', glass: 'M58 35c11-9 20-11.500 36-11.500V35ZM99 23.500c15 0 25 3 35 11.500H99Z', wheels: [48, 150, 12.500], line: 'M22 44h154' },
  comfort: { body: 'M8 58c-3-11 0-19 9-21l28-4c14-12 28-17 52-17 23 0 36 5 51 17l34 5c11 2 14 10 12 20Z', glass: 'M53 34c12-10 23-13.500 41-13.500V34ZM99 20.500c17 0 29 3.500 40 13.500H99Z', wheels: [45, 155, 13], line: 'M16 45h172M60 39h74' },
  luxury: { body: 'M5 58c-2-11 1-18 10-20l26-3c12-11 25-16 47-16 21 0 33 5 46 15l46 5c12 2 16 9 14 19Z', glass: 'M50 35.500c10-8 20-12 36-12v12ZM91 23.500c15 0 25 3.500 35 12H91Z', wheels: [43, 159, 14], line: 'M12 47h178M44 38l88-1', grille: true },
  suv: { body: 'M12 58c-2-12-2-24 4-30 7-10 14-15 28-16h56c14 0 24 6 36 18l38 5c10 2 13 11 12 23Z', glass: 'M27 31c4-8 9-13 18-13h13v13ZM63 18h34v13H63ZM102 18c10 0 18 4 27 13h-27Z', wheels: [46, 152, 15], line: 'M14 42h168', rails: true },
  ev: { body: 'M12 58c-4-10-1-18 8-22 24-13 42-19 70-19 30 0 52 7 74 20 14 2 22 9 21 21Z', glass: 'M40 34c17-8 30-11.500 48-11.500V34ZM93 22.500c23 0 39 4 55 13L93 34Z', wheels: [46, 153, 14], sign: 'bar' },
  taxi: { body: 'M12 58c-3-11-2-20 5-25 20-11 39-16 64-16 27 0 41 5 56 17l37 6c11 2 13 9 11 18Z', glass: 'M36 33c14-7 26-10.500 42-10.500V34ZM83 22.500c21 0 32 3.500 44 12L83 34Z', wheels: [46, 151, 12.500], sign: 'taxi', line: 'M16 46h166' },
  'premium-taxi': { body: 'M9 58c-3-15-3-31 3-39 4-7 12-10 24-10h74c17 0 27 7 39 21l33 7c10 2 11 10 9 21Z', glass: 'M22 30c1-9 5-14 14-14h16v14ZM57 16h34v14H57ZM96 16h13c12 0 20 5 28 14H96Z', wheels: [44, 154, 13], sign: 'taxi', line: 'M12 43h172M94 12v44' },
};
const shade = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;

/** A small side view of a car or bicycle in its paint. Drawn, so that choosing costs no 3D models. */
export function VehicleArt({ id, colour }: { id: string; colour: string }) {
  const c = CARS[id];
  if (!c) return <CycleArt id={id} colour={colour} />;
  const [w1, w2, r] = c.wheels, y = 70 - r;
  return (
    <svg viewBox="0 0 200 76" className="art" aria-hidden>
      <ellipse cx="100" cy="70.500" rx="92" ry="4" fill="#10202a" opacity=".22" />
      <path d={c.body} fill={colour} stroke={shade(colour, 0.55)} strokeWidth="1.200" />
      <path d={c.body} fill="#fff" opacity=".13" clipPath="inset(0 0 42% 0)" />
      <path d="M14 58h172v-4H14Z" fill={shade(colour, 0.5)} />
      <path d={c.glass} fill="#25333c" /><path d={c.glass} fill="#9cc4d4" opacity=".35" clipPath="inset(0 0 55% 0)" />
      {c.line && <path d={c.line} stroke={shade(colour, 0.62)} strokeWidth="1.300" fill="none" />}
      {c.rails && <path d="M36 10.500h66" stroke="#2a3338" strokeWidth="2.500" strokeLinecap="round" />}
      {c.grille && <path d="M190 42v10M187 41.500v11" stroke="#d9dbda" strokeWidth="1.600" />}
      {c.sign === 'taxi' && <><rect x={id === 'taxi' ? 72 : 60} y={id === 'taxi' ? 9.500 : 2} width="24" height="8" rx="2" fill="#fffdf8" stroke="#20323a" strokeWidth=".8" /><text x={id === 'taxi' ? 84 : 72} y={id === 'taxi' ? 16 : 8.500} fontSize="6.500" fontWeight="800" textAnchor="middle" fill="#20323a">TAXI</text></>}
      {c.sign === 'bar' ? <path d="M176 41l8 4" stroke="#dff4ff" strokeWidth="2.500" strokeLinecap="round" /> : <path d="M175 40.500l9 3-1 4-8-2Z" fill="#fff7d8" />}
      <path d="M13 41l5-1v7h-5.500Z" fill="#c8252b" />
      {[w1, w2].map((x) => <g key={x}><circle cx={x} cy={y} r={r + 2.500} fill="#141b20" /><circle cx={x} cy={y} r={r} fill="#20282d" /><circle cx={x} cy={y} r={r * 0.62} fill="#c9cfd2" />{[0, 72, 144, 216, 288].map((a) => <path key={a} d={`M${x} ${y}v${-r * 0.58}`} stroke="#5d676d" strokeWidth="2.200" transform={`rotate(${a} ${x} ${y})`} />)}<circle cx={x} cy={y} r="2" fill="#39444a" /></g>)}
    </svg>
  );
}

function CycleArt({ id, colour }: { id: string; colour: string }) {
  const small = id === 'ebike', r = small ? 16 : 21, y = 70 - r, tyre = id === 'mountain' ? 4.600 : id === 'road' ? 1.700 : small ? 4 : 2.700, a = small ? 60 : 58, b = small ? 138 : 143, seat = small ? 17 : id === 'road' ? 16 : 15;
  const frame = id === 'city' ? `M${a} ${y}h34L82 22M92 ${y}C104 42 118 38 129 24M${a} ${y}L85 32` : small ? `M${a} ${y}h34L84 26M94 ${y}L128 28` : `M${a} ${y}h36L84 24h43L94 ${y}M${a} ${y}L84 24`;
  return (
    <svg viewBox="0 0 200 76" className="art" aria-hidden>
      <ellipse cx="100" cy="70.500" rx="66" ry="3" fill="#10202a" opacity=".2" />
      {[a, b].map((x) => <g key={x} fill="none"><circle cx={x} cy={y} r={r - tyre / 2} stroke="#20282d" strokeWidth={tyre} strokeDasharray={id === 'mountain' ? '3 1' : undefined} /><circle cx={x} cy={y} r={r - tyre - 0.500} stroke="#aab2b6" strokeWidth="1" />{[0, 30, 60, 90, 120, 150].map((t) => <path key={t} d={`M${x - r + tyre} ${y}h${(r - tyre) * 2}`} stroke="#8d969b" strokeWidth=".45" transform={`rotate(${t} ${x} ${y})`} />)}</g>)}
      <path d={frame} fill="none" stroke={colour} strokeWidth={small ? 5 : id === 'mountain' ? 4.200 : 3.200} strokeLinecap="round" strokeLinejoin="round" />
      {small && <path d="M100 47l19-15" stroke="#1b1d20" strokeWidth="7" strokeLinecap="round" />}
      <path d={`M128 22L${b} ${y}`} stroke={id === 'mountain' ? '#1b1d20' : colour} strokeWidth={id === 'mountain' ? 5 : 3} strokeLinecap="round" />
      <path d={`M83 25l-2-${25 - seat}M74 ${seat}h16`} stroke="#1b1d20" strokeWidth="3.200" strokeLinecap="round" fill="none" />
      <path d={id === 'road' ? 'M127 23l-1-6h11c5 0 5 9-1 9h-3' : id === 'mountain' ? 'M127 23l-2-8 5-1' : 'M127 24l-3-12c-2-3-7-3-11-1'} stroke="#1b1d20" strokeWidth="2.800" fill="none" strokeLinecap="round" />
      {id === 'city' && <><path d="M129 17h19l-3 13h-13Z" fill="#b98d5b" stroke="#7a5a35" /><path d={`M${a - 23} ${y - 4}a24 24 0 0 1 32-17M${b - 12} ${y - 21}a24 24 0 0 1 34 14`} stroke={colour} strokeWidth="2.200" fill="none" /></>}
      <circle cx="93" cy={y} r="5.500" fill="none" stroke="#39444a" strokeWidth="2.200" /><path d={`M93 ${y}l5 8h5`} stroke="#39444a" strokeWidth="2.200" fill="none" strokeLinecap="round" />
    </svg>
  );
}
