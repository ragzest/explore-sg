/** Ids shared with pipeline/heights.py and pipeline/build.py. */
export const CATEGORIES = [
  'Building', 'HDB flats', 'HDB carpark', 'HDB shops and services', 'Apartments', 'Landed house', 'Office or commercial',
  'Shopping', 'Industrial', 'Education', 'Civic, health or worship', 'Transport', 'Shelter', 'Hotel',
] as const;
export const HDB_CATS = [1, 2, 3];

/** How each height was derived. Index 0 to 2 come from records, the rest are estimates. */
export const HEIGHT_SOURCES = [
  'From HDB storey count', 'Mapped in OpenStreetMap', 'From mapped storey count',
  'Estimated from similar buildings nearby', 'Estimated from building type', 'Estimated from satellite images, 2023', 'Published figure for this building',
] as const;

/** Which facade and roof a building gets. Ids shared with pipeline/styles.py. */
export const STYLE = {
  PLAIN: 0, HDB_SLAB: 1, HDB_BLOCK: 2, HDB_PREMIUM: 3, HDB_TOWER: 4, CARPARK: 5, CONDO_TOWER: 6, CONDO_LOW: 7, HOUSE: 8, HOUSE_ROW: 9, SHOPHOUSE: 10,
  OFFICE_GLASS: 11, OFFICE_GRID: 12, MALL: 13, SHED: 14, FACTORY: 15, SCHOOL: 16, HERITAGE: 17, HDB_SHOPS: 18, TANK: 19, CANOPY: 20,
} as const;

export const AREA = {
  LAND: 0, FAR: 1, PARK: 2, FOREST: 3, GRASS: 4, WATER: 5, SAND: 6, PITCH: 7, POOL: 8, PLAZA: 9, APRON: 10,
  WETLAND: 11, GOLF: 12, BUILT: 13, SEA: 14, SHOAL: 15, SHALLOW: 16, ESTATE: 17,
} as const;
/** Painter's order: the ground is coplanar, so later kinds simply cover earlier ones. */
export const AREA_ORDER = [16, 15, 0, 1, 13, 17, 12, 2, 4, 3, 11, 6, 9, 10, 7, 5, 8, 14];

export const LINE_COLOURS = ['#888888', '#d42e12', '#009645', '#9016b2', '#fa9e0d', '#005ec4', '#9d5b25', '#748477', '#e0607e', '#9aa4a8'];
export const LINE_NAMES = ['', 'North South', 'East West', 'North East', 'Circle', 'Downtown', 'Thomson-East Coast', 'LRT', 'Sentosa Express', 'Under construction'];
const CODE_LINE: Record<string, number> = { NS: 1, EW: 2, CG: 2, NE: 3, CC: 4, CE: 4, DT: 5, TE: 6, BP: 7, SE: 7, SW: 7, PE: 7, PW: 7, ST: 7, PT: 7 };
export const lineOfCode = (code: string) => CODE_LINE[code.slice(0, 2)] ?? (/^S\d/.test(code) ? 8 : 9);

export interface BuildingMeta { n?: string; o?: string; b?: string; s?: string; y?: number; u?: number; p?: string; /** commonest HDB flat model in resale records */ f?: string; /** homes by type, in the order of FLATS */ t?: number[] }
export const FLATS = ['one or two-room', 'three-room', 'four-room', 'five-room', 'executive or larger'] as const;
export interface Area { name: string; x: number; y: number; km2: number; blocks: number; homes: number; year: number; outline: number[] }
export interface Station { name: string; codes: string[]; x: number; y: number; open: boolean }
export interface Landmark { id: string; name: string; note: string; height: number; x: number; y: number; shapes: { h: number; ring: number[] }[]; /** The real building still stands in the tiles. */ kept?: 1; /** Unit vector (east, north) to the street the front faces. */ front?: [number, number]; path?: [number, number][] }
export interface Index {
  tileSize: number; origin: [number, number]; tiles: [number, number, number, number][]; areas: Area[]; stations: Station[];
  landmarks: Landmark[]; buildings: number; built: string; overture: string; hdb: string;
}
/** kind, label, x, y, tile, building, postal code */
export type SearchEntry = [string, string, number, number, number?, number?, string?];
export type Sections = Record<string, Uint8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | Float32Array>;
