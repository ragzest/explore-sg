import { airframe, type HelicopterId } from './flight/helicopter';
import { GARAGE, type VehicleId } from './garage';
import type { Body, Eyes } from './types';

/*
 * How each vehicle moves. Its size and the driver's eye come from its model in garage.ts; power, grip and lean are
 * estimates, tuned by feel. Nothing goes faster than a careful driver would in the city.
 */
type Ride = { body: Body; eyes: Eyes };
const size = (id: VehicleId) => { const { length, width, wheelbase } = GARAGE[id]; return { length, width, wheelbase }; };
const car = (id: VehicleId, body: Partial<Body> = {}, eyes: Partial<Eyes> = {}): Ride => ({
  body: { ...size(id), tall: GARAGE[id].height, maxSpeed: 25, maxReverse: 4, accel: 3.4, brake: 8, coast: 1, grip: 5.5, steer: 0.56, steerTime: 0.45, lean: -0.008, ...body },
  eyes: { back: 8, up: 3, ahead: 7, eye: GARAGE[id].eye, ...eyes },
});
const cycle = (id: VehicleId, body: Partial<Body> = {}, eyes: Partial<Eyes> = {}): Ride => ({
  body: { ...size(id), maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4, ...body },
  eyes: { back: 3.7, up: 1.9, ahead: 2.8, eye: GARAGE[id].eye, tilt: 0.42, ...eyes },
});

export const CARS_RIDE = {
  sedan: car('sedan'),
  comfort: car('comfort', { accel: 3.6, steerTime: 0.5, lean: -0.01 }, { back: 8.4 }),
  luxury: car('luxury', { accel: 4.4, coast: 0.8, steerTime: 0.55, lean: -0.011 }, { back: 9, up: 3.1 }),
  suv: car('suv', { accel: 3, brake: 7.4, grip: 4.7, steerTime: 0.5, lean: -0.016 }, { back: 8.8, up: 3.7 }),
  ev: car('ev', { accel: 5.2, coast: 2.4, grip: 5.8, steerTime: 0.38, lean: -0.006 }),
  taxi: car('taxi', { accel: 3.1 }),
  'premium-taxi': car('premium-taxi', { accel: 3.8, coast: 0.9, steerTime: 0.52, lean: -0.013 }, { back: 9.2, up: 3.7 }),
};
/** Only size, top speed and seat: how a helicopter flies is in flight/. */
const air = (id: HelicopterId): Ride => { const { air: f, view: v } = airframe(id); return { body: { ...size(id), tall: GARAGE[id].height, maxSpeed: f.speed, maxReverse: f.back, accel: f.push, brake: f.push, coast: 1, grip: f.pull, steer: 0, steerTime: 0.4, lean: 0 }, eyes: { back: v.back, up: 4, ahead: 12, eye: v.eye } }; };
export const AIR_RIDE = { tourer: air('tourer'), bubble: air('bubble'), twin: air('twin') };
export const CYCLE_RIDE = {
  city: cycle('city'),
  road: cycle('road', { maxSpeed: 9.2, accel: 2.1, coast: 0.32, steerTime: 0.32, lean: 0.085 }, { back: 3.9, tilt: 0.36 }),
  mountain: cycle('mountain', { maxSpeed: 6.6, accel: 1.9, brake: 5.2, coast: 0.6, grip: 4.4 }),
  // Power-assisted bicycles stop helping at 25 km/h in Singapore
  ebike: cycle('ebike', { maxSpeed: 25 / 3.6, accel: 2.5, brake: 4.8, coast: 0.5, sprint: undefined }),
};
