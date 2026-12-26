/** Colours of a station as photos show them. What is left out keeps the colours of its kind of roof. Sources: docs/city/stations.md */
export interface Look { roof?: string; edge?: string; struts?: string; room?: string; door?: string; /** Along the eaves of a concrete roof. */ awning?: string; /** Metres the edge of the roof hangs down. */ deep?: number }
const RED = '#9a6962', BROWN = '#866f64';
const LOOKS: Record<string, Look> = {
  NS1: { roof: '#805b56', edge: '#8f6660' },
  NS3: { roof: RED, edge: '#935851', room: '#a45c55', door: '#7f4843' },
  NS2: { edge: '#946350', room: '#a45c55', door: '#7f4843' },
  NS4: { roof: '#97726a', edge: '#6f4842' },
  BP1: { roof: RED, edge: '#7f4e49' },
  NS7: { roof: '#4d6660', edge: '#3f5c54', struts: '#5b7f74', room: '#9a7566', door: '#35534f' },
  NS8: { roof: '#6d5057', edge: '#5b4048', struts: '#76686c', room: '#c9c3b8', door: '#6d4a50' },
  BP9: { roof: '#3f4b66', edge: '#38445c' },
  NS9: { roof: '#939996' },
  NS10: { roof: '#66798a', edge: '#4a5862', struts: '#8d989e', room: '#b9b7ae', door: '#59656a' },
  NS11: { roof: '#835c58', edge: '#734c47', struts: '#688077', room: '#a18c80', door: '#3c4f4c' },
  NS12: { roof: '#737a77', edge: '#dfe3e2' },
  NS13: { roof: BROWN, edge: '#554540' },
  NS14: { roof: '#9f8179', edge: '#624a43', room: '#b0a698' },
  NS15: { roof: '#8e9390', edge: '#b9beba', deep: 1.3 },
  EW2: { room: '#c9a53a', door: '#a88a35' },
  EW19: { room: '#8aa7bf', door: '#5c7f9c', awning: '#a0bccd' },
  EW23: { room: '#8aa7bf', door: '#5c7f9c', awning: '#a0c1cb' },
  EW7: { struts: '#b29a79' },
};
/** Stations of the Bukit Panjang line without a photo of their own */
const BUKIT_PANJANG: Look = { roof: '#7c8794', edge: '#5f6a78' };
export const lookOf = (codes: string[]): Look => codes.map((c) => LOOKS[c]).find(Boolean) ?? (codes[0]?.startsWith('BP') ? BUKIT_PANJANG : {});
