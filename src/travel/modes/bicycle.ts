import { rideModel } from '../garage';
import { F, NetworkCourse, network } from '../network';
import { cycleSound } from '../sounds';
import { tours } from '../tours';
import type { TravelMode } from '../types';

export const bicycle: TravelMode = {
  id: 'bicycle', name: 'Bicycle', icon: 'bicycle', horn: 'bell', nowhere: 'No path near there, so you start at Marina Bay',
  body: { length: 1.75, width: 0.6, wheelbase: 1.06, maxSpeed: 7.5, maxReverse: 1.2, accel: 1.8, brake: 4.5, coast: 0.45, grip: 3.6, steer: 0.62, steerTime: 0.4, lean: 0.075, sprint: 1.4 },
  eyes: { back: 3.7, up: 1.9, ahead: 2.8, eye: [0, 1.56, 0.09], tilt: 0.42 },
  home: { x: 2560, y: -8170, heading: 1 },
  course: (ctx) => new NetworkCourse(network(ctx), F.BIKE, { oneWay: true, prefer: (e) => (e.flags & F.CYCLE ? -25 : 0) }),
  routes: (ctx) => tours(ctx, 'bicycle', 5.8),
  model: (_, chosen) => rideModel(chosen?.id ?? 'city', chosen?.colour),
  sound: cycleSound,
};
