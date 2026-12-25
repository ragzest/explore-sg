/** Traffic lights run on a made-up fixed timing: two phases of 32 s, each 26 s green, 3 s amber and 3 s all red. */
export const CYCLE = 64, GREEN = 26, AMBER = 3;
export const RED = 2;

/** 0 green, 1 amber, 2 red. `group` is the junction and `phase` 0 or 1, from pipeline/roadside.py */
export function signal(time: number, group: number, phase: number) {
  const t = (((time + (group % 97) * 7.3 - phase * CYCLE / 2) % CYCLE) + CYCLE) % CYCLE;
  return t < GREEN ? 0 : t < GREEN + AMBER ? 1 : RED;
}
/** The same in the shader. */
export const SIGNAL = /* glsl */ `
float signalAt(float time, float group, float phase){
  float t = mod(time + mod(group, 97.) * 7.3 - phase * ${CYCLE / 2}., ${CYCLE}.);
  return t < ${GREEN}. ? 0. : t < ${GREEN + AMBER}. ? 1. : 2.;
}`;
