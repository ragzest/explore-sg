/** Somebody whom another part moves and the people part draws, such as a passenger at a bus stop. */
export interface Guest {
  /** Picks the looks, from 0 to 1. Keep it the same for the same person. */
  id: number;
  /** Scene metres, x east and y north, `up` metres above the sea. */
  x: number; y: number; up: number; /** Radians clockwise from north. */ heading: number; /** Metres a second. */ speed: number;
}

/** Lists of people by whatever key their owner likes. Only the nearest {@link MOST_GUESTS} are drawn. */
export const guests = new Map<string, readonly Guest[]>();
export const MOST_GUESTS = 40;
/** Whether anybody draws them yet. Until then their owner can show something simpler. */
export const host = { ready: false };
