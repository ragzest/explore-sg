/** Colours of a station as photos show them. What is left out keeps the colours of its kind of roof. Sources: docs/city/stations.md */
export interface Look { roof?: string; edge?: string; struts?: string; room?: string; door?: string }
const RED = '#9a6962', BROWN = '#866f64';
const LOOKS: Record<string, Look> = {
  NS1: { roof: '#805b56', edge: '#8f6660' },
  NS3: { roof: RED, edge: '#935851', room: '#a45c55', door: '#7f4843' },
  NS2: { edge: '#946350', room: '#a45c55', door: '#7f4843' },
  NS4: { roof: '#97726a', edge: '#6f4842' },
  BP1: { roof: RED, edge: '#7f4e49' },
  NS9: { roof: '#939996' },
  NS10: { roof: '#66798a', edge: '#4a5862', struts: '#8d989e', room: '#b9b7ae', door: '#59656a' },
  NS11: { roof: '#835c58', edge: '#734c47', struts: '#688077', room: '#a18c80', door: '#3c4f4c' },
  NS12: { roof: '#737a77', edge: '#dfe3e2' },
  NS13: { roof: BROWN, edge: '#554540' },
  NS14: { roof: '#9f8179', edge: '#624a43', room: '#b0a698' },
  EW7: { struts: '#b29a79' },
};
export const lookOf = (codes: string[]): Look => codes.map((c) => LOOKS[c]).find(Boolean) ?? {};
