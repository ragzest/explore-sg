import type { TravelMode } from '../types';
import { bicycle } from './bicycle';
import { bus } from './bus';
import { car } from './car';
import { scooter } from './scooter';

/** Every way to travel, in the order the switcher shows them. Add a mode here. */
export const MODES: TravelMode[] = [bicycle, scooter, car, bus];
