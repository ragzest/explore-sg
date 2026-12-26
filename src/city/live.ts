/** Where a train is now. x east and y north in scene metres, `up` metres above the ground, `speed` in metres a second. */
export interface LiveTrain { x: number; y: number; up: number; speed: number; underground: boolean }

/** `rain` from 0, dry, to 1, a downpour. `bolt` is the latest flash of lightning: a new id each time, and how many metres away. The sounds part plays its thunder. */
export interface Weather { rain: number; bolt: { id: number; distance: number } | null }

/**
 * Things that change and that one part offers to another. A part that is missing or broken leaves its entry null, so check before
 * calling. The list is the same array each time, filled afresh: read it at once and do not keep it.
 */
export const live: { trains: null | (() => readonly LiveTrain[]); weather: null | (() => Weather) } = { trains: null, weather: null };
