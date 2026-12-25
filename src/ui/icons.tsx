const P: Record<string, string> = {
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 4.5 4.5', layers: 'm12 4 9 5-9 5-9-5 9-5Zm-9 9.5 9 5 9-5', map: 'M4 20V9l5-4v15m0-15 6 4v11m0-11 5-3v14H4',
  close: 'M6 6l12 12M18 6 6 18', home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', tilt: 'M4 16l5-8h6l5 8H4Z',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4', dusk: 'M3 18h18M6 14a6 6 0 0 1 12 0M12 3v3M4.5 7.5 6 9m13.5-1.5L18 9', moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5Z',
  info: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 7v5m0-8v.01', link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1',
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[name]} /></svg>;
}
