import { useEffect, useState } from 'react';
import type { Course } from '../core/data';
import { photo } from '../photos';

const PATHS: Record<string, string> = {
  landmark: 'M12 3v3M8 21V11l4-5 4 5v10M5 21h14M12 13v3', neighbourhood: 'M3 21h18M5 21v-9l4-3 4 3v9M13 21V7l3-2 3 2v14M8 15h2', estate: 'M4 21V6h9v15M13 21V10h7v11M7 9h3M7 13h3M7 17h3M16 14h1.500M16 17.500h1.500',
  park: 'M12 21v-6M12 15a5 5 0 0 1-3.500-8.500 3.800 3.800 0 0 1 7 0A5 5 0 0 1 12 15ZM5 21h14', waters: 'M3 17c1.500 0 1.500 1.500 3 1.500S7.500 17 9 17s1.500 1.500 3 1.500 1.500-1.500 3-1.500 1.500 1.500 3 1.500 1.500-1.500 3-1.500M5 14l1-3h12l1 3M12 11V4l5 4h-5', hidden: 'M12 3a6 6 0 0 1 6 6c0 4-6 5-6 8M12 21h.01',
  star: 'M12 3.500l2.500 5.300 5.800.7-4.300 4 1.100 5.800L12 16.400l-5.100 2.900L8 13.500l-4.300-4 5.800-.7L12 3.500Z', medal: 'M8 3l4 7 4-7M12 10a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11Zm0 3.500v4', crown: 'M4 18h16l1-10-5 4-4-7-4 7-5-4 1 10Z', flag: 'M6 21V4h11l-2.500 4L17 12H6',
  flame: 'M12 3c1 4 5 5.500 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2.500 1.500 2.500C11.500 9 10.500 6 12 3Z', shield: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Zm-3 9 2 2 4-4', pin: 'M12 21c4-5 6-8 6-11a6 6 0 0 0-12 0c0 3 2 6 6 11Zm0-13.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5Z', sparkle: 'M12 3l1.800 6.200L20 11l-6.200 1.800L12 19l-1.800-6.200L4 11l6.200-1.800L12 3Z',
  map: 'M4 19V8l5-3 6 3 5-3v11l-5 3-6-3-5 3Zm5-14v11m6-8v11', bicycle: 'M5.500 12.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Zm13 0a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7ZM5.500 16l4-7h6l3 7M9.500 9l3.500 7h-7.500M8 7h3M15.500 9l-1-3H17', scooter: 'M18.500 15.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM5.500 15.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM7.500 17.500h6l3.500-3L15 5h-3.500',
  car: 'M4 16.500v-4l2-5.500h12l2 5.500v4H4Zm0-4h16M7 16.500V19M17 16.500V19M7.500 14.500h.01M16.500 14.500h.01', boat: 'M4 15h16l-2.500 5h-11L4 15Zm2 0v-4h9l3 4M10 11V6', helicopter: 'M4 5h13M10.500 5v3M4.500 13a5 5 0 0 1 5-5h2.500l3.500 3.500L21 12v2l-6 .5-1.500 2.500H9a4.500 4.500 0 0 1-4.500-4Zm0 0H10V8M6 20h10M9 17v3M13 17v3M21 9.500v5', explore: 'M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17Zm3.800 4.700-2.300 5.300-5.300 2.300 2.300-5.300 5.300-2.300Z', clock: 'M12 4a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17Zm0 4v4.500l3 2', lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.500 11h13v9h-13v-9Z', check: 'M5 12.500l4.500 4.500L19 7.500', close: 'M6 6l12 12M18 6 6 18', back: 'M14 5l-7 7 7 7', play: 'M8 5l11 7-11 7V5Z',
};
export function Glyph({ name, size = 20 }: { name: string; size?: number }) {
  return <svg className="glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name] ?? PATHS.star} /></svg>;
}

/** Animals one meets in Singapore. Each is drawn in a 64 unit square on the player's own colour. */
export const AVATARS: Record<string, [string, React.ReactNode]> = {
  otter: ['Otter', <><path d="M20 60q-3-12 3-20h18q6 8 3 20z" fill="#6b4a35" /><path d="M25 60q-2-10 7-14 9 4 7 14z" fill="#dcc3a0" /><circle cx="14" cy="25" r="4" fill="#5b3e2c" /><circle cx="50" cy="25" r="4" fill="#5b3e2c" /><ellipse cx="32" cy="29" rx="20" ry="15" fill="#7d5940" /><ellipse cx="32" cy="36" rx="15" ry="9" fill="#ecd9bd" /><ellipse cx="32" cy="30.500" rx="4.500" ry="3" fill="#2c211b" /><path d="M32 33v3m-4 2q4 2.500 8 0M20 34l-10-1m10 4-9 3m33-6 10-1m-10 4 9 3" stroke="#2c211b" strokeWidth="1.400" fill="none" strokeLinecap="round" /><circle cx="21.500" cy="25" r="2.600" fill="#221813" /><circle cx="42.500" cy="25" r="2.600" fill="#221813" /></>],
  cat: ['Kampung cat', <><path d="M12 10l17 12-15 12zM52 10 35 22l15 12z" fill="#d9793a" /><path d="M15.500 16l9 7-8 6zM48.500 16l-9 7 8 6z" fill="#f4b9a5" /><ellipse cx="32" cy="37" rx="21" ry="18" fill="#e8924a" /><path d="M32 20v8m-6-7 2 6m10-6-2 6" stroke="#b65c25" strokeWidth="3" strokeLinecap="round" /><ellipse cx="32" cy="45" rx="11" ry="8" fill="#fbe9d2" /><path d="M29 41h6l-3 3z" fill="#c2505a" /><path d="M32 44v2m-4 2q4 2 8 0" stroke="#3a2418" strokeWidth="1.600" fill="none" strokeLinecap="round" /><ellipse cx="22.500" cy="36" rx="3" ry="3.800" fill="#2b3a22" /><ellipse cx="41.500" cy="36" rx="3" ry="3.800" fill="#2b3a22" /></>],
  hornbill: ['Hornbill', <><path d="M14 58q-4-34 18-40 17-2 17 16-2 18-14 24z" fill="#23272b" /><path d="M20 58q3-13 14-15l1 15z" fill="#f7f3e8" /><path d="M42 27q20 1 19 21-7-9-23-8z" fill="#f2b134" /><path d="M31 17q13-10 23 3-2 7-14 7z" fill="#e2702f" /><circle cx="35" cy="29" r="5" fill="#f7f3e8" /><circle cx="36" cy="29" r="2.600" fill="#171a1c" /></>],
  turtle: ['Sea turtle', <><ellipse cx="13" cy="39" rx="10" ry="5" transform="rotate(30 13 39)" fill="#7fb06a" /><ellipse cx="50" cy="45" rx="8" ry="4.500" transform="rotate(35 50 45)" fill="#7fb06a" /><path d="M9 43a21 18 0 0 1 42 0z" fill="#3f7d55" /><path d="M20 42l4-10 9-5 8 6 3 9M24 32l9 10 8-9" stroke="#a6cf8a" strokeWidth="2.200" fill="none" strokeLinejoin="round" /><circle cx="54" cy="33" r="7.500" fill="#8fc078" /><circle cx="56" cy="31.500" r="1.900" fill="#17271c" /></>],
  rooster: ['Junglefowl', <><path d="M18 60q-6-32 14-38 18 6 14 38z" fill="#c65a25" /><path d="M22 60q2-20 10-20t10 20z" fill="#e89a3c" /><path d="M22 21q-4-9 3-8 0-8 6-4 5-7 8 1 7-1 4 9z" fill="#d6293a" /><circle cx="32" cy="27" r="11" fill="#e07a33" /><path d="M28 31h8l-4 7z" fill="#f6d56a" /><path d="M29 38q3 8 6 0z" fill="#d6293a" /><circle cx="27" cy="26" r="2.200" fill="#211510" /><circle cx="37" cy="26" r="2.200" fill="#211510" /></>],
  butterfly: ['Birdwing', <><path d="M31 32Q14 4 7 18q-3 15 23 19zM33 32Q50 4 57 18q3 15-23 19z" fill="#1f2f2b" /><path d="M29 38Q9 38 15 51q7 8 16-9zM35 38q20 0 14 13-7 8-16-9z" fill="#f5c932" /><path d="M26 30 14 20m12 14L12 29m26 1 12-10M38 34l14-5" stroke="#8fd6a8" strokeWidth="2" strokeLinecap="round" /><path d="M32 24v24" stroke="#5b3d2a" strokeWidth="4.500" strokeLinecap="round" /><path d="M31 23q-2-8-7-9m9 9q2-8 7-9" stroke="#1f2f2b" strokeWidth="1.600" fill="none" strokeLinecap="round" /></>],
};
export const COLOURS = ['#ffd24a', '#ff8fa6', '#8fd3b6', '#8cc4ee', '#c3a8ee', '#f7a46b'];
export const Face = ({ id, colour, size = 44 }: { id: string; colour: string; size?: number }) => <svg className="face" width={size} height={size} viewBox="0 0 64 64" style={{ background: colour }} aria-hidden>{(AVATARS[id] ?? AVATARS.otter)[1]}</svg>;

export const far = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const Bar = ({ at, label }: { at: number; label?: string }) => <i className="g-bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(at * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(1, at) * 100}%` }} /></i>;
/** 1 to 3 chillies, as on a menu. */
export const Heat = ({ level }: { level: number }) => <span className="heat" title={['Easy', 'Medium', 'Hard'][level - 1]} aria-label={['Easy', 'Medium', 'Hard'][level - 1]}>{[1, 2, 3].map((i) => <svg key={i} width="13" height="17" viewBox="0 0 13 17" className={i <= level ? 'on' : ''} aria-hidden><path d="M8.500 4.500c2 5-1 10.500-7 11.500 3-3 2-6 2.500-9 .3-2 1-3 2.500-3s2 .5 2 .5Z" fill="currentColor" /><path d="M7 4q0-2 2-3" stroke="currentColor" strokeWidth="1.500" fill="none" strokeLinecap="round" /></svg>)}</span>;

/** The shape of a route. */
export function Shape({ c, w = 120, h = 80 }: { c: Course; w?: number; h?: number }) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < c.line.length; i += 2) { x0 = Math.min(x0, c.line[i]); x1 = Math.max(x1, c.line[i]); y0 = Math.min(y0, -c.line[i + 1]); y1 = Math.max(y1, -c.line[i + 1]); }
  const k = Math.min((w - 16) / (x1 - x0 || 1), (h - 16) / (y1 - y0 || 1)), ox = (w - (x1 - x0) * k) / 2 - x0 * k, oy = (h - (y1 - y0) * k) / 2 - y0 * k;
  const n = Math.max(1, Math.floor(c.line.length / 2 / 160)), pts: string[] = [];
  for (let i = 0; i < c.line.length / 2; i += n) pts.push(`${(c.line[i * 2] * k + ox).toFixed(1)},${(-c.line[i * 2 + 1] * k + oy).toFixed(1)}`);
  const e = c.line.length - 2;
  return <svg className="shape" viewBox={`0 0 ${w} ${h}`} aria-hidden><polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><circle cx={c.line[0] * k + ox} cy={-c.line[1] * k + oy} r="4.500" className="from" /><circle cx={c.line[e] * k + ox} cy={-c.line[e + 1] * k + oy} r="4.500" className="to" /></svg>;
}

/** The player's own picture of a place, or its sign. */
export function Snap({ id, icon, colour, n }: { id: string; icon: string; colour: string; /** Changes when there may be a new picture. */ n?: number }) {
  const [src, set] = useState<string | null>(null);
  useEffect(() => { let on = true; void photo(id).then((u) => { if (on) set(u); }); return () => { on = false; }; }, [id, n]);
  return <span className="snap" style={{ '--c': colour } as React.CSSProperties}>{src ? <img src={src} alt="" /> : <Glyph name={icon} size={34} />}</span>;
}
