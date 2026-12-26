/**
 * Traffic lights run on a made-up fixed timing. Each phase takes 32 s: 26 s green, 3 s amber and 3 s all red. Two take turns
 * where two roads cross, numbered 0 and 1, and three where three roads meet, numbered 2 to 4. See phases() in pipeline/roadside.py
 */
const TURN = 32;
export const GREEN = 26, AMBER = 3;
export const RED = 2;

/** 0 green, 1 amber, 2 red. `group` is the junction. */
export function signal(time: number, group: number, phase: number) {
  const cycle = (phase > 1 ? 3 : 2) * TURN, t = (((time + (group % 97) * 7.3 - (phase > 1 ? phase - 2 : phase) * TURN) % cycle) + cycle) % cycle;
  return t < GREEN ? 0 : t < GREEN + AMBER ? 1 : RED;
}
/** The same in the shader. */
export const SIGNAL = /* glsl */ `
float signalAt(float time, float group, float phase){
  float three = step(1.5, phase), t = mod(time + mod(group, 97.) * 7.3 - (phase - 2. * three) * ${TURN}., ${TURN}. * (2. + three));
  return t < ${GREEN}. ? 0. : t < ${GREEN + AMBER}. ? 1. : 2.;
}`;
