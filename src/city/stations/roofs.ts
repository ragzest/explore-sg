/** Which roof a station has. Numbers shared with pipeline/city/stations.py */
export const ROOF = { PITCHED: 0, DOMES: 1, VAULT: 2, MALAY: 3, CHINESE: 4, FRAME: 5, EXPO: 6, WAVES: 7, FLAT: 8 } as const;
export const ROOF_COLOUR = ['#9aa5a6', '#c9cfcd', '#cfd4d2', '#8f4a35', '#7f5b45', '#b9c1c3', '#c7ccd2', '#dfe4e4', '#6f777a'];

const arc = (u: number) => Math.sqrt(Math.max(0, 1 - u * u));
const tent = (t: number, n: number) => Math.abs(((t * n) % 1) * 2 - 1); // 1 at the ends of each of n parts, 0 in the middle

/**
 * Height of a roof above the platform. u runs from -1 to 1 across it, t from 0 to 1 along it, w is half its width in metres.
 * `full` is how much of the width it covers there.
 */
export function roofAt(kind: number, u: number, t: number, w: number): { h: number; full: number } {
  switch (kind) {
    // Rounded segments, one after the other like a caterpillar
    case ROOF.DOMES: return { h: 3.9 + (1.2 + w * 0.3) * arc(u * 0.97) * (0.8 + 0.2 * Math.sqrt(1 - tent(t, 9) ** 2)), full: 1 };
    case ROOF.VAULT: return { h: 3.7 + w * 0.36 * arc(u * 0.96), full: 1 };
    // Steep gables whose ridges sweep up to a point at both ends
    case ROOF.MALAY: return { h: 3.8 + (1 - Math.abs(u)) ** 1.25 * (4.2 + 2.6 * tent(t, 3) ** 2), full: 1 };
    // Hollow slopes that turn up at the eaves
    case ROOF.CHINESE: return { h: 3.8 + 4.6 * (1 - Math.abs(u)) ** 1.8 + 0.5 * Math.max(0, Math.abs(u) - 0.8) * 5, full: 1 };
    case ROOF.FRAME: return { h: 7.4 - 0.5 * u * u, full: 1 };
    // One long ellipse of titanium
    case ROOF.EXPO: return { h: 5 + 2.6 * arc(u) * arc(2 * t - 1), full: Math.max(0.04, arc((2 * t - 1) * 0.999)) * 1.25 };
    case ROOF.WAVES: return { h: 5 + 0.9 * Math.sin(t * Math.PI * 7) * (1 - 0.4 * u * u) + 0.7 * (1 - u * u), full: 1 };
    // A flat deck of dark panels behind a deep white edge
    case ROOF.FLAT: return { h: 4.6 + (Math.abs(u) > 0.9 ? 0 : 0.35), full: 1.04 };
    default: return { h: 3.9 + 3 * (1 - Math.abs(u)), full: 1 };
  }
}
