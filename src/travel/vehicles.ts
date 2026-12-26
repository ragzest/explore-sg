import { CARS_RIDE, CYCLE_RIDE } from './handling';
import type { Body, Eyes, TravelMode } from './types';

/** A car or bicycle to choose from. It rides on the course of its mode, with its own size, power and cameras. */
export interface Vehicle {
  id: string; name: string;
  /** One short sentence for the card. */
  kind: string;
  mode: 'car' | 'bicycle';
  /** Paint to choose from. The first is its own. */
  colours: string[];
  body: Body; eyes: Eyes;
}

const PAINT = ['#8e1512', '#f1f2f0', '#1b1d20', '#8d9296', '#1f3f73', '#23513f'];
const FRAME = ['#2f9c8f', '#1b1d20', '#c33a2c', '#e2b23a', '#3565a8'];

export const VEHICLES: Vehicle[] = [
  { id: 'sedan', name: 'Standard sedan', kind: 'Everyday city driving', mode: 'car', colours: PAINT, ...CARS_RIDE.sedan },
  { id: 'comfort', name: 'Comfort sedan', kind: 'Longer, softer and quieter', mode: 'car', colours: PAINT, ...CARS_RIDE.comfort },
  { id: 'luxury', name: 'Luxury sedan', kind: 'Long, heavy and quick', mode: 'car', colours: ['#1b1d20', '#d9dbda', '#1f3f73', '#5a5f63'], ...CARS_RIDE.luxury },
  { id: 'suv', name: 'SUV', kind: 'You sit higher and see further', mode: 'car', colours: PAINT, ...CARS_RIDE.suv },
  { id: 'ev', name: 'Electric car', kind: 'Quick off the line, slows when you let go', mode: 'car', colours: ['#f1f2f0', '#1f3f73', '#1b1d20', '#8d9296', '#8e1512'], ...CARS_RIDE.ev },
  { id: 'taxi', name: 'Taxi', kind: 'A Singapore street taxi', mode: 'car', colours: ['#1c5fb4', '#e8c51d', '#c8252b', '#f1f2f0'], ...CARS_RIDE.taxi },
  { id: 'premium-taxi', name: 'Premium taxi', kind: 'A chauffeur drive', mode: 'car', colours: ['#1b1d20', '#e9eae8'], ...CARS_RIDE['premium-taxi'] },
  { id: 'city', name: 'City bicycle', kind: 'Upright and easy', mode: 'bicycle', colours: FRAME, ...CYCLE_RIDE.city },
  { id: 'road', name: 'Road bike', kind: 'Light and fast', mode: 'bicycle', colours: FRAME, ...CYCLE_RIDE.road },
  { id: 'mountain', name: 'Mountain bike', kind: 'Slower, with grip for tight bends', mode: 'bicycle', colours: FRAME, ...CYCLE_RIDE.mountain },
  { id: 'ebike', name: 'Electric bicycle', kind: 'Pulls away by itself, up to 25 km/h', mode: 'bicycle', colours: FRAME, ...CYCLE_RIDE.ebike },
];
export const vehicle = (id: string) => VEHICLES.find((v) => v.id === id);
/** What a mode rides when nothing was chosen. */
export const usual = (mode: string) => VEHICLES.find((v) => v.mode === mode);
/** The mode with the size, power and cameras of a vehicle. */
export const fitted = (mode: TravelMode, v: Vehicle): TravelMode => ({ ...mode, body: v.body, eyes: v.eyes });
