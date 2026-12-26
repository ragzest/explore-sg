import type { TravelMode } from '../types';
import { bicycle } from './bicycle';
import { boat } from './boat';
import { bus } from './bus';
import { cablecar } from './cablecar';
import { car } from './car';
import { helicopter } from './helicopter';
import { scooter } from './scooter';

/** Every way to travel, in the order the switcher shows them. Add a mode here. */
export const MODES: TravelMode[] = [bicycle, scooter, car, bus, boat, cablecar, helicopter];
