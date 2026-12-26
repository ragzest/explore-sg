import { mission } from './missions';
import { levelOf, type Save } from './progress';

export type Shelf = 'car' | 'taxi' | 'suv' | 'bicycle' | 'boat' | 'helicopter';
export const SHELVES: Record<Shelf, string> = { car: 'Cars', taxi: 'Taxis', suv: 'SUVs', bicycle: 'Bicycles', boat: 'Boats', helicopter: 'Helicopters' };
/** 1 for every day, 2 fine, 3 special. */
export const TIERS = ['', 'Everyday', 'Fine', 'Special'];

/** How something is won. Missions and boats name what has to be done, so that nothing depends on luck. */
export type Need = { level: number } | { mission: string } | { badge: string; text: string } | { sail: string };
export interface Item { id: string; name: string; note: string; shelf: Shelf; mode: string; tier: 1 | 2 | 3; need?: Need }
export const ITEMS: Item[] = [
  { id: 'sedan', name: 'Standard sedan', note: 'Yours from the first day', shelf: 'car', mode: 'car', tier: 1 },
  { id: 'comfort', name: 'Comfort sedan', note: 'Longer, softer and quieter', shelf: 'car', mode: 'car', tier: 1, need: { level: 3 } },
  { id: 'ev', name: 'Electric car', note: 'Quick off the line, and slows when you let go', shelf: 'car', mode: 'car', tier: 2, need: { mission: 'orchard' } },
  { id: 'luxury', name: 'Luxury sedan', note: 'Long, heavy and quick', shelf: 'car', mode: 'car', tier: 3, need: { level: 10 } },
  { id: 'taxi', name: 'Street taxi', note: 'With a roof sign and a meter', shelf: 'taxi', mode: 'car', tier: 1, need: { mission: 'quarters' } },
  { id: 'premium-taxi', name: 'Premium taxi', note: 'For guests from the airport', shelf: 'taxi', mode: 'car', tier: 3, need: { mission: 'airport' } },
  { id: 'suv', name: 'SUV', note: 'You sit higher and see further', shelf: 'suv', mode: 'car', tier: 2, need: { mission: 'faber' } },
  { id: 'city', name: 'City bicycle', note: 'Upright and easy', shelf: 'bicycle', mode: 'bicycle', tier: 1 },
  { id: 'mountain', name: 'Mountain bike', note: 'Slower, with grip for tight bends', shelf: 'bicycle', mode: 'bicycle', tier: 1, need: { mission: 'connector' } },
  { id: 'ebike', name: 'Electric bicycle', note: 'Pulls away by itself, up to 25 km/h', shelf: 'bicycle', mode: 'bicycle', tier: 2, need: { level: 5 } },
  { id: 'road', name: 'Road bike', note: 'Light and fast', shelf: 'bicycle', mode: 'bicycle', tier: 2, need: { mission: 'eastcoast' } },
  { id: 'bumboat', name: 'Bumboat', note: 'For the river, the bay and the way to Ubin', shelf: 'boat', mode: 'boat', tier: 1 },
  { id: 'launch', name: 'Harbour launch', note: 'For the open sea around the islands', shelf: 'boat', mode: 'boat', tier: 2, need: { sail: 'Go out to sea in one, for example on the mission Southern Islands' } },
  { id: 'electric', name: 'Electric boat', note: 'Quiet, for the reservoirs', shelf: 'boat', mode: 'boat', tier: 2, need: { sail: 'Take one out on a reservoir, for example on the mission Sweet water' } },
  { id: 'tourer', name: 'Sightseeing single', note: 'A glass nose, and good at everything', shelf: 'helicopter', mode: 'helicopter', tier: 1 },
  { id: 'bubble', name: 'Classic bubble', note: 'Slow, nimble, and all of it view', shelf: 'helicopter', mode: 'helicopter', tier: 2, need: { mission: 'landings' } },
  { id: 'twin', name: 'Twin engine', note: 'Large, fast and steady', shelf: 'helicopter', mode: 'helicopter', tier: 3, need: { mission: 'coastrun' } },
];
export const item = new Map(ITEMS.map((i) => [i.id, i]));

/** Special paint, for everything but boats. */
export interface Coat { id: string; name: string; hex: string; need: Need }
export const COATS: Coat[] = [
  { id: 'kaya', name: 'Kaya green', hex: '#5f8f4a', need: { level: 4 } },
  { id: 'nonya', name: 'Nonya pink', hex: '#d85f86', need: { badge: 'area', text: 'Complete a planning area' } },
  { id: 'orchid', name: 'Orchid', hex: '#7a3f92', need: { badge: 'parks', text: 'Find 15 parks' } },
  { id: 'national', name: 'National red', hex: '#c8102e', need: { badge: 'season', text: 'Finish a mission that runs only at its time of year' } },
  { id: 'gold', name: 'Golden time', hex: '#b98a1e', need: { badge: 'golds', text: 'Win 5 gold medals' } },
];

export function met(s: Save, n?: Need) {
  if (!n) return true;
  if ('level' in n) return levelOf(s.xp) >= n.level;
  if ('mission' in n) return !!s.missions[n.mission];
  if ('badge' in n) return !!s.badges[n.badge];
  return false; // boats come with the event `aboard`
}
/** What to do for it, in one line. */
export const how = (n: Need) => ('level' in n ? `Reach level ${n.level}` : 'mission' in n ? `Finish the mission ${mission.get(n.mission)!.name}` : 'badge' in n ? n.text : n.sail);
/** What a mission brings besides XP. */
export const prize = (id: string) => ITEMS.find((i) => i.need && 'mission' in i.need && i.need.mission === id);
/** Vehicles that are earned now and not yet in the garage. */
export const earned = (s: Save) => ITEMS.filter((i) => !s.vehicles[i.id] && met(s, i.need));
