import type { MODELS } from './models';

/** A vehicle that is parked. The traffic part draws it together with the moving ones, so it costs no draw calls of its own. */
export interface Standing { name: keyof typeof MODELS; x: number; y: number; /** radians clockwise from north */ heading: number; colour: [number, number, number]; /** 0 to 1, for the number plate */ tone: number }

/** Parked vehicles by whatever key the part that owns them likes. Call `touch()` after a change. */
export const standing = new Map<string, Standing[]>();
export const changes = { count: 0 };
export const touch = () => { changes.count++; };
