/** SVY21 / Singapore TM (EPSG:3414) to WGS84 degrees, by the standard transverse Mercator series. */
const a = 6378137, f = 1 / 298.257223563, lat0 = (1.366666 * Math.PI) / 180, lon0 = (103.833333 * Math.PI) / 180;
const FE = 28001.642, FN = 38744.572;
const e2 = 2 * f - f * f, e4 = e2 * e2, e6 = e4 * e2;
const arc = (p: number) =>
  a * ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * p - ((3 * e2) / 8 + (3 * e4) / 32) * Math.sin(2 * p) + ((15 * e4) / 256) * Math.sin(4 * p));

export function toLatLon(east: number, north: number): [number, number] {
  const M = arc(lat0) + (north - FN);
  let p = lat0;
  for (let i = 0; i < 6; i++) p += (M - arc(p)) / a;
  const s = Math.sin(p), t = Math.tan(p), nu = a / Math.sqrt(1 - e2 * s * s);
  const rho = (a * (1 - e2)) / (1 - e2 * s * s) ** 1.5, d = (east - FE) / nu;
  const psi = nu / rho;
  const lat = p - ((nu * t) / rho) * (d * d / 2 - (d ** 4 / 24) * (5 + 3 * t * t + psi));
  const lon = lon0 + (d - (d ** 3 / 6) * (psi + 2 * t * t)) / Math.cos(p);
  return [(lat * 180) / Math.PI, (lon * 180) / Math.PI];
}
