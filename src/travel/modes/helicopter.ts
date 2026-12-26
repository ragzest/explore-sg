import { airframe, helicopterModel, HELICOPTERS, CHOPPERS, type HelicopterId } from '../flight/helicopter';
import { Pilot } from '../flight/pilot';
import { TOURS } from '../flight/sights';
import { rotorSound } from '../flight/sound';
import type { Course, Move, Pose, TravelMode } from '../types';

/** The sky is open everywhere. Which roofs are below is for the flight itself to know. */
class OpenSky implements Course {
  prepare() {}
  async place(x: number, y: number, heading = 0): Promise<Pose> { return { x: Math.max(-26000, Math.min(28000, x)), y: Math.max(-16500, Math.min(16500, y)), heading }; }
  move(_from: Pose, to: Pose): Move { return { x: to.x, y: to.y, hit: 0 }; }
}

export const helicopter: TravelMode = {
  id: 'helicopter', name: 'Helicopter', icon: 'helicopter', nowhere: 'You start at Marina Bay',
  body: { length: 12.6, width: 2.2, wheelbase: 2.4, tall: 3.3, maxSpeed: 68, maxReverse: 14, accel: 5, brake: 5, coast: 1, grip: 6, steer: 0, steerTime: 0.4, lean: 0 },
  eyes: { back: 19, up: 4, ahead: 12, eye: CHOPPERS.tourer.eye },
  // Off the eastern side of the bay, with the skyline in front
  home: { x: 3900, y: -7550, heading: -2.15 },
  course: () => new OpenSky(),
  routes: async () => TOURS,
  model: (_, chosen) => { const id = HELICOPTERS.includes(chosen?.id as HelicopterId) ? (chosen!.id as HelicopterId) : 'tourer'; return helicopterModel(id, chosen?.colour ?? CHOPPERS[id].colours[0].hex); },
  sound: rotorSound,
  flight: (ctx, chosen) => new Pilot(ctx, () => airframe(HELICOPTERS.includes(chosen() as HelicopterId) ? (chosen() as HelicopterId) : 'tourer')),
  cameras: { third: ['Behind', 'Follows behind, with the city below'], first: ['Cockpit', 'From the pilot’s seat'], high: ['Cinematic', 'Slow shots round the helicopter'], free: ['Orbit', 'Drag to go round it, scroll for distance'] },
};
