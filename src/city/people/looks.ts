/** Who the 16 models are, in the order of PEOPLE in pipeline/cast.py, and what they may wear. The colours and shares are made up. */
export interface Look { id: string; /** Out of about a hundred people. */ share: number; phone: boolean; child?: boolean; /** Dressed for a run. */ sport?: boolean; /** Metres a second. */ pace: number; tops: string[]; bottoms: string[]; /** Top and skirt in one colour. */ suit?: boolean; /** Models that may walk along. */ with: string[] }
const TEES = ['#f1f0ec', '#f1f0ec', '#1f2226', '#1f2226', '#2c3c57', '#8d9297', '#7d2a2c', '#3f5f4a', '#b9c7d3', '#d8b56a', '#c96f4a', '#4a6f97'];
const SHIRTS = ['#eceff2', '#eceff2', '#bccde0', '#bccde0', '#8fa9c6', '#e3d9e4', '#2e3a4c', '#d9dfd5', '#5d6470'];
const SLACKS = ['#24272d', '#24272d', '#2b3448', '#4c4f55', '#6d6353'];
const JEANS = ['#3b4e6b', '#2a3750', '#5b7391', '#202329', '#7b7361', '#33363b'];
const SHORTS = ['#2b2f36', '#8c8068', '#3f4b3c', '#53606f', '#1d1f23', '#b3a58a'];
const BRIGHT = ['#f3f1ec', '#e6b8b3', '#d9727a', '#f0d9a2', '#9fc3bd', '#7f9cc4', '#23262c', '#c9b4d6', '#b8493f', '#f3f1ec'];
const SOFT = ['#8d5a74', '#5b7f7a', '#c08a86', '#4f5f86', '#a58a5b', '#3d3f55', '#b7a0b9', '#7b8f6a'];
export const LOOKS: Look[] = [
  { id: 'student', share: 11, phone: true, sport: true, pace: 1.35, tops: TEES, bottoms: SHORTS, with: ['casual', 'weekend', 'abang', 'commuter'] },
  { id: 'office', share: 9, phone: true, pace: 1.45, tops: SHIRTS, bottoms: SLACKS, with: ['executive', 'engineer', 'office'] },
  { id: 'engineer', share: 7, phone: true, pace: 1.4, tops: SHIRTS, bottoms: [...SLACKS, ...JEANS], with: ['office', 'commuter', 'executive'] },
  { id: 'abang', share: 8, phone: true, pace: 1.35, tops: TEES, bottoms: JEANS, with: ['kakak', 'student', 'abang'] },
  { id: 'uncle', share: 9, phone: false, pace: 1.05, tops: ['#f1f0ec', '#f1f0ec', '#9fb2c2', '#6a7f8e', '#c8b796', '#4e5a66', '#8a4b43'], bottoms: SHORTS, with: ['auntie', 'uncle'] },
  { id: 'visitor', share: 4, phone: true, sport: true, pace: 1.25, tops: TEES, bottoms: SHORTS, with: ['tourist', 'visitor'] },
  { id: 'elder', share: 4, phone: false, pace: 1.05, tops: SHIRTS, bottoms: SLACKS, with: ['commuter', 'elder'] },
  { id: 'boy', share: 3, phone: false, child: true, pace: 1.15, tops: [...BRIGHT, '#2f6fa8'], bottoms: SHORTS, with: ['casual', 'auntie', 'abang'] },
  { id: 'casual', share: 11, phone: true, sport: true, pace: 1.3, tops: BRIGHT, bottoms: ['#5b7391', '#3b4e6b', '#e9e6df', '#202329', '#a9b9cc'], with: ['student', 'weekend', 'casual'] },
  { id: 'executive', share: 7, phone: true, pace: 1.35, tops: ['#eceff2', '#eceff2', '#d9c9c4', '#bccde0', '#2b2f3a'], bottoms: ['#24272d', '#24272d', '#3a4256', '#6b5b57'], with: ['office', 'executive'] },
  { id: 'kakak', share: 7, phone: true, pace: 1.2, tops: SOFT, bottoms: SOFT, suit: true, with: ['abang', 'kakak'] },
  { id: 'commuter', share: 7, phone: true, pace: 1.35, tops: BRIGHT, bottoms: JEANS, with: ['engineer', 'casual', 'commuter'] },
  { id: 'auntie', share: 9, phone: false, pace: 1.05, tops: [...SOFT, '#d9727a', '#e9d8c4'], bottoms: ['#2b2f36', '#53465a', '#6d6353', '#39465c'], with: ['uncle', 'auntie'] },
  { id: 'weekend', share: 7, phone: true, pace: 1.25, tops: BRIGHT, bottoms: ['#c9b89a', '#37474f', '#a55a4a', '#ded6c8', '#58705f', '#2c3150'], with: ['casual', 'student'] },
  { id: 'tourist', share: 4, phone: true, pace: 1.25, tops: BRIGHT, bottoms: ['#5b7391', '#c9b89a', '#e9e6df'], with: ['visitor', 'tourist'] },
  { id: 'girl', share: 3, phone: false, child: true, pace: 1.1, tops: BRIGHT, bottoms: ['#5b7391', '#3b4e6b', '#c97b8b'], with: ['kakak', 'weekend', 'auntie'] },
];

/** What cloth() in draw.ts can print: broad stripes, a picture on the chest, checks, flowers, pinstripes, dots, and batik over the whole dress. */
export const PRINT = { NONE: 0, STRIPES: 1, CHEST: 2, CHECKS: 3, FLOWERS: 4, PINSTRIPES: 5, DOTS: 6, BATIK: 7 } as const;
const { NONE, STRIPES, CHEST, CHECKS, FLOWERS, PINSTRIPES, DOTS, BATIK } = PRINT;
/** Which of them each look may wear, all equally often. Made up. */
export const PRINTS: Record<string, readonly number[]> = {
  student: [NONE, NONE, CHEST, CHEST, STRIPES], abang: [NONE, NONE, CHEST, STRIPES], uncle: [NONE, NONE, STRIPES, CHECKS], visitor: [NONE, CHEST, CHECKS, STRIPES],
  office: [NONE, NONE, PINSTRIPES, CHECKS], engineer: [NONE, NONE, PINSTRIPES, CHECKS], elder: [NONE, CHECKS, PINSTRIPES], boy: [CHEST, CHEST, STRIPES, NONE], girl: [CHEST, DOTS, STRIPES, FLOWERS],
  casual: [NONE, NONE, CHEST, STRIPES, DOTS], executive: [NONE, NONE, NONE, DOTS], kakak: [NONE, NONE, BATIK, BATIK], commuter: [NONE, NONE, STRIPES, FLOWERS], auntie: [NONE, FLOWERS, FLOWERS, DOTS], weekend: [NONE, NONE, FLOWERS, STRIPES], tourist: [NONE, CHEST, FLOWERS, STRIPES],
};
