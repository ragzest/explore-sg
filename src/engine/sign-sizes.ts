/** LTA's sign codes: 1 prohibits, 2 warns, 3 informs, 4 is a plate below another sign, 5 orders, 6 names a street. */
export const isStreetName = (code: number) => code >= 6001 && code <= 6004;

const SHORT: Record<string, string> = {
  Road: 'Rd', Avenue: 'Ave', Street: 'St', Drive: 'Dr', Crescent: 'Cres', Close: 'Cl', Place: 'Pl', Terrace: 'Ter', Jalan: 'Jln', Lorong: 'Lor', Bukit: 'Bt', Gardens: 'Gdns', Upper: 'Upp', Central: 'Ctrl', Park: 'Pk', Heights: 'Hts',
  Expressway: 'Expwy', Kampong: 'Kg', Tanjong: 'Tg', Saint: 'St', Boulevard: 'Blvd', Industrial: 'Ind', North: 'Nth', South: 'Sth',
};
/** A street name as its plate writes it, such as Bt Timah Rd. A name of one word stays whole. */
export const plateName = (name: string) => { const w = name.split(' '); return w.length > 1 ? w.map((v, i) => (v === 'Park' && i < w.length - 1 ? v : SHORT[v] ?? v)).join(' ') : name; };
export const PLATE_HIGH = 0.3;
/** Width of a name plate in metres. It grows with the name, up to what a cell of the lettering holds. */
export const plateWide = (name: string) => Math.min(2.1, 0.24 + 0.115 * plateName(name).length);

/** Width, height and height of the lower edge, in metres. LTA's typical sizes for city roads, not surveyed. */
export function iconSize(code: number): [number, number, number] {
  if (code === 4006 || code === 4028 || code === 3113) return [0.6, 0.6, 0.75];
  if (code === 5007 || code === 5011 || code === 3114) return [0.6, 0.6, 0.55];
  if (code === 1014) return [0.45, 0.45, 1.5];
  if (WIDE.has(code)) return [1.8, 1.8, 2.1];
  const group = Math.floor(code / 1000);
  return group === 2 ? [0.75, 0.75, 2.1] : group === 4 ? [0.6, 0.6, 1.9] : [0.6, 0.6, 2.1];
}
/** Large green direction signs. */
export const WIDE = new Set([3035, 3110, 3178, 3109, 3179, 3028]);
