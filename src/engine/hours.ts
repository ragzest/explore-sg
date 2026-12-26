import { Color, Vector3 } from 'three';
import { SKIES, type Sky } from './palette';

const step = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Sunrise and sunset in Singapore move by only half an hour through the year. */
export const RISE = 7, SET = 19.1;
/** Sun height in degrees at an hour of the day. */
export const sunHeight = (h: number) => 76 * Math.sin((Math.PI * (h - RISE)) / (SET - RISE));

/** Sky at any hour, mixed from the day, dusk and night looks. */
export function skyAt(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24, up = h > RISE - 3 && h < SET + 3 ? sunHeight(h) : -60;
  const day = step(up, 4, 26), dark = 1 - step(up, -12, 1), dusk = Math.max(0, 1 - day - dark), W: [Sky, number][] = [[SKIES.day, day], [SKIES.dusk, dusk], [SKIES.night, dark]];
  const mix = (f: (s: Sky) => number) => W.reduce((n, [s, w]) => n + f(s) * w, 0);
  const colour = (f: (s: Sky) => Color) => { const c = new Color(0, 0, 0); for (const [s, w] of W) { const o = f(s); c.r += o.r * w; c.g += o.g * w; c.b += o.b * w; } return c; };
  // The sun fades out at the horizon and the moon takes over, so the light never swings across the sky
  const a = Math.PI / 2 + (Math.PI * (h - RISE)) / (SET - RISE), e = (Math.max(7, up) * Math.PI) / 180, moon = up < 0;
  const dir = moon ? SKIES.night.dir.clone() : new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  return {
    ...(up > 26 ? SKIES.day : dark > 0.5 ? SKIES.night : SKIES.dusk),
    sun: colour((s) => s.sun), sunPower: moon ? SKIES.night.sunPower * (1 - step(up, -10, -1)) : (SKIES.day.sunPower * day + SKIES.dusk.sunPower * (1 - day)) * step(up, -1, 5),
    dir, top: colour((s) => s.top), horizon: colour((s) => s.horizon), ground: colour((s) => s.ground), zenith: colour((s) => s.zenith), haze: colour((s) => s.haze), glow: colour((s) => s.glow),
    ambient: mix((s) => s.ambient), night: mix((s) => s.night), exposure: mix((s) => s.exposure),
  };
}
export const clock = (h: number) => {
  const m = Math.round((h * 60) / 5) * 5, H = Math.floor(m / 60) % 24, part = H < 5 || H >= 21 ? 'at night' : H < 12 ? 'in the morning' : H < 17 ? 'in the afternoon' : 'in the evening';
  return `${H % 12 || 12}:${String(m % 60).padStart(2, '0')} ${part}`;
};
