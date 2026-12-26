import type { Body, Eyes } from './types';

/*
 * How each vehicle moves. Lengths, widths and wheelbases are those of a typical car or bicycle of its kind; power, grip
 * and lean are estimates, tuned by feel. Nothing goes faster than a careful driver would in the city.
 */
type Ride = { body: Body; eyes: Eyes };
const car = (body: Partial<Body>, eyes: Partial<Eyes> = {}): Ride => ({
  body: { length: 4.6, width: 1.84, wheelbase: 2.72, maxSpeed: 25, maxReverse: 4, accel: 3.4, brake: 8, coast: 1, grip: 5.5, steer: 0.56, steerTime: 0.45, lean: -0.008, ...body },
  eyes: { back: 8, up: 3, ahead: 7, eye: [0.38, 1.22, 0.18], ...eyes },
});
const cycle = (body: Partial<Body>, eyes: Partial<Eyes> = {}): Ride => ({
  body: { length: 1.75, width: 0.6, wheelbase: 1.06, maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4, ...body },
  eyes: { back: 3.7, up: 1.9, ahead: 2.8, eye: [0, 1.56, 0.09], tilt: 0.42, ...eyes },
});

export const CARS_RIDE = {
  sedan: car({}),
  comfort: car({ length: 4.88, wheelbase: 2.82, accel: 3.6, steerTime: 0.5, lean: -0.01 }, { back: 8.4 }),
  luxury: car({ length: 5.2, width: 1.92, wheelbase: 3.1, accel: 4.4, coast: 0.8, steerTime: 0.55, lean: -0.011 }, { back: 9, up: 3.1 }),
  suv: car({ length: 4.7, width: 1.88, tall: 1.75, wheelbase: 2.72, accel: 3, brake: 7.4, grip: 4.7, steerTime: 0.5, lean: -0.016 }, { back: 8.8, up: 3.7, eye: [0.38, 1.46, 0.16] }),
  ev: car({ length: 4.72, width: 1.86, wheelbase: 2.88, accel: 5.2, coast: 2.4, grip: 5.8, steerTime: 0.38, lean: -0.006 }),
  taxi: car({ length: 4.6, width: 1.8, wheelbase: 2.7, accel: 3.1 }),
  'premium-taxi': car({ length: 4.95, width: 1.87, wheelbase: 2.94, accel: 3.8, coast: 0.9, steerTime: 0.52, lean: -0.01 }, { back: 8.7 }),
};
export const CYCLE_RIDE = {
  city: cycle({}),
  road: cycle({ length: 1.7, width: 0.5, wheelbase: 0.99, maxSpeed: 9.2, accel: 2.1, coast: 0.32, steerTime: 0.32, lean: 0.085 }, { back: 3.9, eye: [0, 1.46, -0.02], tilt: 0.36 }),
  mountain: cycle({ length: 1.85, width: 0.72, wheelbase: 1.16, maxSpeed: 6.6, accel: 1.9, brake: 5.2, coast: 0.6, grip: 4.4 }),
  // Power-assisted bicycles stop helping at 25 km/h in Singapore
  ebike: cycle({ wheelbase: 1.1, maxSpeed: 25 / 3.6, accel: 2.5, brake: 4.8, coast: 0.5, sprint: undefined }),
};
