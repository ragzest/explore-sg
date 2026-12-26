import { GARAGE, rideModel } from '../garage';
import { F, NetworkCourse, network } from '../network';
import { engineSound } from '../sounds';
import { tours } from '../tours';
import type { TravelMode } from '../types';

export const car: TravelMode = {
  id: 'car', name: 'Car', icon: 'car', nowhere: 'No road near there, so you start at Marina Bay',
  body: { length: 4.6, width: 1.84, wheelbase: 2.72, maxSpeed: 25, maxReverse: 4, accel: 3.4, brake: 8, coast: 1, grip: 5.5, steer: 0.56, steerTime: 0.45, lean: -0.008 },
  eyes: { back: 8, up: 3, ahead: 7, eye: GARAGE.sedan.eye },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.CAR, { oneWay: true, prefer: (e) => (e.cls > 5 ? 40 : 0) }),
  routes: (ctx) => tours(ctx, 'car', 13),
  model: (_, chosen) => rideModel(chosen?.id ?? 'sedan', chosen?.colour),
  sound: (a, out) => engineSound(a, out),
};
