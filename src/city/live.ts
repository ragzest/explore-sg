/** Where a train is now. x east and y north in scene metres, `up` metres above the ground, `speed` in metres a second. */
export interface LiveTrain { x: number; y: number; up: number; speed: number; underground: boolean }

/**
 * Moving things that one part offers to another. A part that is missing or broken leaves its entry null, so check before
 * calling. The list is the same array each time, filled afresh: read it at once and do not keep it.
 */
export const live: { trains: null | (() => readonly LiveTrain[]) } = { trains: null };
