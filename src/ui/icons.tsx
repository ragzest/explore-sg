const P: Record<string, string> = {
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 4.5 4.5', layers: 'm12 4 9 5-9 5-9-5 9-5Zm-9 9.5 9 5 9-5', map: 'M4 20V9l5-4v15m0-15 6 4v11m0-11 5-3v14H4',
  close: 'M6 6l12 12M18 6 6 18', home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', tilt: 'M4 16l5-8h6l5 8H4Z',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0-5v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4', dusk: 'M3 18h18M6 14a6 6 0 0 1 12 0M12 3v3M4.5 7.5 6 9m13.5-1.5L18 9', moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5 7.5 7.5 0 1 0 19 14.5Z',
  bicycle: 'M5.500 12.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Zm13 0a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7ZM5.500 16l4-7h6l3 7M9.500 9l3 7 3-7M8 6.500h3M14 5.500h2.500',
  scooter: 'M18.500 15.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM5.500 15.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM7.500 17.500h6l3.500-3L15 5h-3.500',
  cablecar: 'M3 6l18-3M12 4.500V9M6 9h12a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Zm-1 6h14M12 9v6',
  car: 'M4 16.500v-4l2-5.500h12l2 5.500v4H4Zm0-4h16M7 16.500V19M17 16.500V19M7.500 14.500h.01M16.500 14.500h.01', bus: 'M5 5h14v12H5V5Zm0 7h14M8 17v2M16 17v2M8 14.500h.01M16 14.500h.01', boat: 'M3 14h18l-3 5H6l-3-5Zm9-10v10M12 5l6 6h-6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  eye: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6Zm9-2.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5Z', sound: 'M4 10v4h3l5 4V6l-5 4H4Zm11.500-1a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11', mute: 'M4 10v4h3l5 4V6l-5 4H4Zm12 0 4 4m0-4-4 4', turn: 'M7 20V9a4.500 4.500 0 0 1 9 0v7m-3.500-3.500L16 16l3.500-3.500', route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7', play: 'M8 5l11 7-11 7V5Z', pause: 'M8 5v14M16 5v14', up: 'M12 19V5m-6 6 6-6 6 6', down: 'M12 5v14m-6-6 6 6 6-6', left: 'M19 12H5m6-6-6 6 6 6', right: 'M5 12h14m-6-6 6 6-6 6',
  swap: 'M8 4v15m-4-4 4 4 4-4M16 20V5m-4 4 4-4 4 4',
  info: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm0 7v5m0-8v.01', link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1',
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[name]} /></svg>;
}
