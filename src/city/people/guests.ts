/** Somebody whom another part moves and the people part draws, such as a passenger at a bus stop. */
export interface Guest {
  /** Picks the looks, from 0 to 1. Keep it the same for the same person. */
  id: number;
  /** Scene metres, x east and y north, `up` metres above the sea. */
  x: number; y: number; up: number; /** Radians clockwise from north. */ heading: number; /** Metres a second. */ speed: number;
  /** On a seat 0.45 m high whose middle is at x, y, with `up` the floor under it. Eating looks right at a table 0.75 m high. */
  pose?: 'sit' | 'eat';
  /** One of the older people, mostly. */
  old?: boolean;
}

/** Lists of people by whatever key their owner likes. Only the nearest {@link MOST_GUESTS} are drawn, and where there are more than 40, fewer people walk by. */
export const guests = new Map<string, readonly Guest[]>();
export const MOST_GUESTS = 90;
/** Whether anybody draws them yet. Until then their owner can show something simpler. */
export const host = { ready: false };
