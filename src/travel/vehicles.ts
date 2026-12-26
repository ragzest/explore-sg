import { GARAGE, type VehicleId } from './garage';
import { AIR_RIDE, CARS_RIDE, CYCLE_RIDE } from './handling';
import type { Body, Eyes, TravelMode } from './types';

/** A car, bicycle or helicopter to choose from. It rides on the course of its mode, with its own size, power and cameras. */
export interface Vehicle {
  id: VehicleId; name: string;
  /** One short sentence for the card. */
  kind: string;
  mode: 'car' | 'bicycle' | 'helicopter';
  /** Paint to choose from. The first is its own. */
  colours: string[];
  body: Body; eyes: Eyes;
}

/** Paint from the model's own list, its usual one first. */
const paint = (id: VehicleId) => GARAGE[id].colours.map((c) => c.hex);

export const VEHICLES: Vehicle[] = [
  { id: 'sedan', name: 'Standard sedan', kind: 'Everyday city driving', mode: 'car', colours: paint('sedan'), ...CARS_RIDE.sedan },
  { id: 'comfort', name: 'Comfort sedan', kind: 'Longer, softer and quieter', mode: 'car', colours: paint('comfort'), ...CARS_RIDE.comfort },
  { id: 'luxury', name: 'Luxury sedan', kind: 'Long, heavy and quick', mode: 'car', colours: paint('luxury'), ...CARS_RIDE.luxury },
  { id: 'suv', name: 'SUV', kind: 'You sit higher and see further', mode: 'car', colours: paint('suv'), ...CARS_RIDE.suv },
  { id: 'ev', name: 'Electric car', kind: 'Quick off the line, slows when you let go', mode: 'car', colours: paint('ev'), ...CARS_RIDE.ev },
  { id: 'taxi', name: 'Taxi', kind: 'A Singapore street taxi', mode: 'car', colours: paint('taxi'), ...CARS_RIDE.taxi },
  { id: 'premium-taxi', name: 'Premium taxi', kind: 'A chauffeur drive', mode: 'car', colours: paint('premium-taxi'), ...CARS_RIDE['premium-taxi'] },
  { id: 'city', name: 'City bicycle', kind: 'Upright and easy', mode: 'bicycle', colours: paint('city'), ...CYCLE_RIDE.city },
  { id: 'road', name: 'Road bike', kind: 'Light and fast', mode: 'bicycle', colours: paint('road'), ...CYCLE_RIDE.road },
  { id: 'mountain', name: 'Mountain bike', kind: 'Slower, with grip for tight bends', mode: 'bicycle', colours: paint('mountain'), ...CYCLE_RIDE.mountain },
  { id: 'ebike', name: 'Electric bicycle', kind: 'Pulls away by itself, up to 25 km/h', mode: 'bicycle', colours: paint('ebike'), ...CYCLE_RIDE.ebike },
  { id: 'tourer', name: 'Sightseeing single', kind: 'A glass nose, and good at everything', mode: 'helicopter', colours: paint('tourer'), ...AIR_RIDE.tourer },
  { id: 'bubble', name: 'Classic bubble', kind: 'Slow, nimble, and all of it view', mode: 'helicopter', colours: paint('bubble'), ...AIR_RIDE.bubble },
  { id: 'twin', name: 'Twin engine', kind: 'Large, fast and steady', mode: 'helicopter', colours: paint('twin'), ...AIR_RIDE.twin },
];
export const vehicle = (id: string) => VEHICLES.find((v) => v.id === id);
/** What a mode rides when nothing was chosen. */
export const usual = (mode: string) => VEHICLES.find((v) => v.mode === mode);
/** The mode with the size, power and cameras of a vehicle. */
export const fitted = (mode: TravelMode, v: Vehicle): TravelMode => ({ ...mode, body: v.body, eyes: v.eyes });
