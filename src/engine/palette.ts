import { Color, Vector3 } from 'three';

export type Mode = 'mini' | 'real' | 'data';
export type DataKind = 'year' | 'levels' | 'type' | 'source';
export type Time = 'day' | 'dusk' | 'night';

// Order follows CATEGORIES
const BUILDINGS: Record<Mode, string[]> = {
  mini: ['#f1ebe0', '#fffbf6', '#ddd6ca', '#f0d9bd', '#f3e6db', '#f6ecdf', '#c7dbe2', '#f4cfb0', '#d9dcd8', '#f3dfae', '#ead9e0', '#cfd8dc', '#d5d8cf', '#d6dcec'],
  real: ['#cfc9bf', '#e4ded4', '#bdb9b2', '#d3c5b2', '#d8d0c6', '#dbd2c5', '#8fa6b2', '#c9bfb4', '#bcc0c0', '#d6c9a8', '#cfc6c2', '#b4bbbf', '#b9bcb6', '#a7b1bf'],
  data: ['#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6', '#e3e5e6'],
};
// Order follows AREA: land, far, park, forest, grass, water, sand, pitch, pool, plaza, apron, wetland, golf, built, sea, shoal, shallow, estate
const GROUND: Record<Mode, string[]> = {
  mini: ['#ebe5d6', '#d3d8cb', '#b4d08c', '#86b573', '#c5d99a', '#5fb7c4', '#f2dfae', '#7fc08c', '#56cfe0', '#e6dccb', '#cfd0cf', '#94b98a', '#a9d183', '#e2dbce', '#58aebf', '#7cc8cc', '#9ddad3', '#dfe5bd'],
  real: ['#c9c4b4', '#b7bcae', '#7f9c5c', '#567a45', '#92a869', '#3d7888', '#dcc99a', '#6b9a6a', '#4fb3c6', '#c7beb0', '#a3a5a6', '#6a875f', '#7ea158', '#bab5aa', '#2f6c80', '#3f8291', '#57979f', '#b3b893'],
  data: ['#f4f5f4', '#e4e8e8', '#dfe9da', '#d3e2d0', '#e6eee0', '#c3d9e2', '#f0ece0', '#dfe9da', '#c3d9e2', '#eeeeec', '#e4e6e7', '#d6e2d6', '#dfe9da', '#eeefee', '#c9dde5', '#d2e3e9', '#dceaee', '#eff2ec'],
};
// motorway .. service, footway
const ROADS: Record<Mode, string[]> = {
  mini: ['#f7b267', '#fbcf8b', '#fffaf0', '#fffaf0', '#fffdf7', '#fffdf8', '#f8f3e8', '#e9d9bd'],
  real: ['#6e7175', '#74777a', '#7a7d80', '#808386', '#86898b', '#8d9092', '#97999a', '#b8ab94'],
  data: ['#c4cbd0', '#ccd2d6', '#d6dbde', '#dce0e3', '#e2e5e7', '#e6e9ea', '#eaeced', '#ececea'],
};

const vecs = (list: string[]) => list.map((h) => { const c = new Color(h); return new Vector3(c.r, c.g, c.b); });
export const PALETTES = Object.fromEntries((['mini', 'real', 'data'] as Mode[]).map((m) => [m, { cat: vecs(BUILDINGS[m]), area: vecs(GROUND[m]), road: vecs(ROADS[m]) }])) as Record<Mode, { cat: Vector3[]; area: Vector3[]; road: Vector3[] }>;

export interface Sky { sun: Color; sunPower: number; dir: Vector3; top: Color; horizon: Color; ambient: number; ground: Color; night: number; exposure: number;
  /** What the sky looks like from the street: overhead, at the horizon, and round a low sun. The colours above belong to the map. */
  zenith: Color; haze: Color; glow: Color }
const sky = (sun: string, sunPower: number, az: number, el: number, top: string, horizon: string, ambient: number, ground: string, night: number, exposure: number, zenith: string, haze: string, glow: string): Sky => {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return { sun: new Color(sun), sunPower, dir: new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)), top: new Color(top), horizon: new Color(horizon), ambient, ground: new Color(ground), night, exposure, zenith: new Color(zenith), haze: new Color(haze), glow: new Color(glow) };
};
export const SKIES: Record<Time, Sky> = {
  day: sky('#fff0d6', 2.7, 226, 44, '#a9d3e6', '#dfeeea', 2.25, '#e6dcc8', 0, 1, '#5b8fd6', '#cbdcec', '#ffe9cc'),
  dusk: sky('#ffc48c', 3.1, 256, 20, '#86a4d6', '#f3dcc8', 1.95, '#a6a3a8', 0.3, 1, '#5877ae', '#c9bcc6', '#ff9a55'),
  night: sky('#9db8ff', 0.8, 226, 50, '#3d568f', '#1a2745', 0.82, '#2a3a6c', 1, 1.1, '#141b2e', '#393a45', '#443e3c'),
};

/** Sequential ramps for the data view, readable in order from light to dark. */
export const RAMPS = {
  year: { stops: ['#5b2a86', '#a83279', '#e4576a', '#f79a5b', '#f9d976'], min: 1960, max: 2020 },
  levels: { stops: ['#d9f0e3', '#8bd0c0', '#3f9fb0', '#2b66a0', '#2a2f6e'], min: 1, max: 45 },
};
export const TYPE_COLOURS = ['#b9bec1', '#d8432f', '#8f6b62', '#f08a4b', '#7b61b3', '#f2c14e', '#2f7fb8', '#e85d9b', '#6d7f8a', '#2fa37c', '#a0c04a', '#4a5a68', '#cfd3d2', '#3fb5c9'];
export const SOURCE_COLOURS = ['#1f7a5c', '#2f9fd0', '#74c0e3', '#f0b75a', '#dfe2e2', '#e9d98f'];
export const ACCENTS = ['#d9694f', '#3f9a94', '#e2a93b', '#5b8fc7', '#c9765f', '#6fa36b', '#b46a8d', '#4d7f9e'];
export { vecs };
