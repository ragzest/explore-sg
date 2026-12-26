/** Which roof a station has. Numbers shared with pipeline/city/stations.py */
export const ROOF = { PITCHED: 0, DOMES: 1, VAULT: 2, MALAY: 3, CHINESE: 4, FRAME: 5, EXPO: 6, WAVES: 7, FLAT: 8, TILED: 9, GABLE: 10, CONCRETE: 11 } as const;
export const ROOF_COLOUR = ['#9aa5a6', '#c9cfcd', '#cfd4d2', '#b48a72', '#7f5b45', '#b9c1c3', '#c7ccd2', '#dfe4e4', '#6f777a', '#ae7056', '#66798a', '#77746c'];

/** Where the lower tier of the Malay roof begins, as a part of half its width. */
const SLIT = 0.52;
/** Points across a roof. Those with edges have a point on each edge. */
const EVEN = Array.from({ length: 13 }, (_, j) => (j / 12) * 2 - 1), GABLE = [-1, -0.5, 0, 0.5, 1], SLAB = [-1, -0.8, 0.8, 1], TIERS = [-1, -SLIT, -SLIT + 1e-4, 0, SLIT - 1e-4, SLIT, 1];
export const across = (kind: number) => (kind === ROOF.MALAY ? TIERS : kind === ROOF.TILED || kind === ROOF.GABLE ? GABLE : kind === ROOF.CONCRETE ? SLAB : EVEN);
/** Gables on a frame that stands on the platform, open at both ends. */
export const tiled = (kind: number) => kind === ROOF.MALAY || kind === ROOF.TILED || kind === ROOF.GABLE;

/** The arch of the domed stations: metres above the platform where it springs, and its rise. */
export const ARCH = [1.5, 5.4] as const;

const arc = (u: number) => Math.sqrt(Math.max(0, 1 - u * u));
const tent = (t: number, n: number) => Math.abs(((t * n) % 1) * 2 - 1); // 1 at the ends of each of n parts, 0 in the middle

/**
 * Height of a roof above the platform. u runs from -1 to 1 across it, t from 0 to 1 along it, w is half its width in metres.
 * `full` is how much of the width it covers there.
 */
export function roofAt(kind: number, u: number, t: number, w: number): { h: number; full: number } {
  switch (kind) {
    // A shallow vault between white ribs, which make it look like a caterpillar
    case ROOF.DOMES: return { h: ARCH[0] + ARCH[1] * arc(u * 0.88), full: 0.88 * 1.03 };
    case ROOF.VAULT: return { h: 3.7 + w * 0.36 * arc(u * 0.96), full: 1 };
    // One steep gable in two tiers, with a dark slit between them. Its ridge rises a little to a point at both ends
    case ROOF.MALAY: { const a = Math.abs(u); return { h: (a < SLIT ? 6.9 + 3.6 * (1 - a / SLIT) : 4 + 2.4 * (1 - a) / (1 - SLIT)) + (a < SLIT ? 1.1 * (1 - a / SLIT) * Math.max(0, tent(t, 1) * 8 - 7) : 0), full: 0.76 }; }
    // Orange tiles over the platform, and only part of the tracks
    case ROOF.TILED: return { h: 3.9 + 4.8 * (1 - Math.abs(u)), full: 0.84 };
    // A lower gable of metal that covers the tracks as well
    case ROOF.GABLE: return { h: 4.4 + 3.4 * (1 - Math.abs(u)), full: 0.97 };
    // Hollow slopes that turn up at the eaves
    case ROOF.CHINESE: return { h: 3.8 + 4.6 * (1 - Math.abs(u)) ** 1.8 + 0.5 * Math.max(0, Math.abs(u) - 0.8) * 5, full: 1 };
    case ROOF.FRAME: return { h: 7.4 - 0.5 * u * u, full: 1 };
    // One long ellipse of titanium
    case ROOF.EXPO: return { h: 5 + 2.6 * arc(u) * arc(2 * t - 1), full: Math.max(0.04, arc((2 * t - 1) * 0.999)) * 1.25 };
    // One long wave that sweeps up at one end, and up again before it falls to the other
    case ROOF.WAVES: return { h: 6.6 + 1.7 * Math.cos((t - 0.03) * Math.PI * 2.6) * (1 - 0.25 * u * u) + 0.9 * (1 - u * u), full: 1.12 };
    // A flat deck of dark panels behind a deep white edge
    case ROOF.FLAT: return { h: 4.6 + (Math.abs(u) > 0.9 ? 0 : 0.35), full: 1.04 };
    // A slab of concrete with sloping awnings along both sides
    case ROOF.CONCRETE: return { h: Math.abs(u) > 0.8 ? 4.1 : 5.2, full: 0.9 };
    default: return { h: 3.9 + 3 * (1 - Math.abs(u)), full: 1 };
  }
}
