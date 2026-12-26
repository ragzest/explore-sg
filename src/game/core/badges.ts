import type { Kind } from './data';
import { MISSIONS } from './missions';
import { areasDone, foundOf, island, streak, totalOf } from './count';
import type { Save } from './progress';

export interface Badge { id: string; name: string; text: string; icon: string; tier: 1 | 2 | 3; need: number; xp: number; have(s: Save): number }

const places = (s: Save) => Object.keys(s.found).length;
const km = (mode: string) => (s: Save) => (s.metres[mode] ?? 0) / 1000;
const golds = (s: Save) => Object.values(s.missions).filter((m) => m.medal === 3).length;
const cat = (c: string) => (s: Save) => MISSIONS.filter((m) => m.cat === c && s.missions[m.id]).length;
const kind = (k: Kind) => (s: Save) => foundOf(s, k);
/** Missions that are there all year. */
const ALWAYS = MISSIONS.filter((m) => !m.season).length;

export const BADGES: Badge[] = [
  { id: 'start', name: 'Hello, Singapore', text: 'Find your first place', icon: 'flag', tier: 1, need: 1, xp: 20, have: places },
  { id: 'places25', name: 'Out and about', text: 'Find 25 places', icon: 'pin', tier: 1, need: 25, xp: 100, have: places },
  { id: 'places100', name: 'Here, there, everywhere', text: 'Find 100 places', icon: 'pin', tier: 2, need: 100, xp: 300, have: places },
  { id: 'icons', name: 'Postcard collector', text: 'Find 20 landmarks', icon: 'landmark', tier: 2, need: 20, xp: 200, have: kind('landmark') },
  { id: 'allicons', name: 'Every postcard', text: 'Find every landmark', icon: 'landmark', tier: 3, need: totalOf('landmark'), xp: 500, have: kind('landmark') },
  { id: 'hoods', name: 'Good neighbour', text: 'Find 30 neighbourhoods', icon: 'neighbourhood', tier: 2, need: 30, xp: 200, have: kind('neighbourhood') },
  { id: 'estates', name: 'Void deck regular', text: 'Find 10 HDB estates', icon: 'estate', tier: 2, need: 10, xp: 200, have: kind('estate') },
  { id: 'parks', name: 'Green thumb', text: 'Find 15 parks', icon: 'park', tier: 2, need: 15, xp: 200, have: kind('park') },
  { id: 'hidden5', name: 'Sharp eyes', text: 'Find 5 hidden places', icon: 'hidden', tier: 2, need: 5, xp: 200, have: kind('hidden') },
  { id: 'hidden', name: 'Nothing stays hidden', text: 'Find every hidden place', icon: 'hidden', tier: 3, need: totalOf('hidden'), xp: 600, have: kind('hidden') },
  { id: 'waters', name: 'Old salt', text: 'Reach 10 piers and waters by boat', icon: 'waters', tier: 2, need: 10, xp: 250, have: kind('waters') },
  { id: 'area', name: 'Local', text: 'Complete a planning area', icon: 'map', tier: 1, need: 1, xp: 100, have: areasDone },
  { id: 'areas10', name: 'Ten towns', text: 'Complete 10 planning areas', icon: 'map', tier: 2, need: 10, xp: 400, have: areasDone },
  { id: 'island', name: '100% Singapore Explorer', text: 'Find everything on the island', icon: 'crown', tier: 3, need: 100, xp: 2000, have: (s) => Math.floor(island(s) * 100) },
  { id: 'bike10', name: 'Warm legs', text: 'Cycle 10 km', icon: 'bicycle', tier: 1, need: 10, xp: 80, have: km('bicycle') },
  { id: 'bike50', name: 'Round island ride', text: 'Cycle 50 km', icon: 'bicycle', tier: 3, need: 50, xp: 400, have: km('bicycle') },
  { id: 'car50', name: 'Certificate of Enjoyment', text: 'Drive 50 km', icon: 'car', tier: 2, need: 50, xp: 200, have: km('car') },
  { id: 'boat10', name: 'Sea legs', text: 'Sail 10 km', icon: 'boat', tier: 2, need: 10, xp: 150, have: km('boat') },
  { id: 'clean', name: 'Not a scratch', text: 'Travel 5 km without a bump', icon: 'shield', tier: 2, need: 5, xp: 200, have: (s) => s.cleanest / 1000 },
  { id: 'missions5', name: 'Reporting for duty', text: 'Finish 5 different missions', icon: 'star', tier: 1, need: 5, xp: 100, have: (s) => Object.keys(s.missions).length },
  { id: 'missions', name: 'Mission complete', text: 'Finish every mission that runs all year', icon: 'star', tier: 3, need: ALWAYS, xp: 1000, have: (s) => MISSIONS.filter((m) => !m.season && s.missions[m.id]).length },
  { id: 'wheels', name: 'Pedal power', text: 'Finish 4 cycling missions', icon: 'bicycle', tier: 2, need: 4, xp: 200, have: cat('cycle') },
  { id: 'captain', name: 'Captain', text: 'Finish 4 missions on the water', icon: 'boat', tier: 2, need: 4, xp: 200, have: cat('water') },
  { id: 'wings', name: 'Bird’s-eye view', text: 'Finish 4 missions from the air', icon: 'helicopter', tier: 2, need: 4, xp: 200, have: cat('air') },
  { id: 'air100', name: 'Frequent flyer', text: 'Fly 100 km', icon: 'helicopter', tier: 2, need: 100, xp: 150, have: km('helicopter') },
  { id: 'season', name: 'In the spirit', text: 'Finish a mission that runs only at its time of year', icon: 'sparkle', tier: 2, need: 1, xp: 200, have: (s) => MISSIONS.filter((m) => m.season && s.missions[m.id]).length },
  { id: 'gold', name: 'Golden time', text: 'Win a gold medal', icon: 'medal', tier: 2, need: 1, xp: 150, have: golds },
  { id: 'golds', name: 'Gold standard', text: 'Win 5 gold medals', icon: 'medal', tier: 3, need: 5, xp: 500, have: golds },
  { id: 'streak', name: 'Three in a row', text: 'Play on 3 days running', icon: 'flame', tier: 1, need: 3, xp: 100, have: (s) => streak(s, s.log[0]?.at ?? s.since) },
];
export const badge = new Map(BADGES.map((b) => [b.id, b]));
