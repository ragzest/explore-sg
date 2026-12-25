import * as THREE from 'three';

/** Keep the order in step with TRADE in facades-city.ts. Everyday shop trades, not real businesses. Columns of sixteen: two for streets and estates, one for malls. */
const SIGNS = [
  'KOPITIAM', 'BAKERY', 'MINIMART', 'CLINIC', 'HAIR SALON', 'HARDWARE', 'LAUNDRY', 'FLORIST', 'CHICKEN RICE', 'PROVISION SHOP', 'OPTICAL', 'DENTAL', 'TUITION CENTRE', 'BUBBLE TEA', 'PET SHOP', 'BOOKS',
  '药房 MEDICAL HALL', 'NASI LEMAK', 'ROTI PRATA', 'TAILOR', 'MOBILE & REPAIR', 'BICYCLES', 'SEAFOOD', 'FRUITS', 'NOODLE HOUSE', 'TOYS', 'ELECTRICAL', 'KOPI & TOAST', 'TEXTILES', '茶 TEA HOUSE', 'FURNITURE', 'SPICES',
  'DEPARTMENT STORE', 'FASHION', 'SHOES', 'BEAUTY', 'JEWELLERY', 'SPORTS', 'CAFE', 'FOOD HALL', 'CINEMA', 'WATCHES', 'SUPERMARKET', 'ELECTRONICS', 'BOOKSTORE', 'HOME & LIVING', 'KIDS', 'EYEWEAR',
];

export function signAtlas() {
  const c = document.createElement('canvas');
  c.width = 1536; c.height = 1024;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const faces = ['800 44px "Bricolage Grotesque Variable", sans-serif', '700 42px Georgia, serif', '900 42px Arial, sans-serif', 'italic 700 42px Georgia, serif'];
  SIGNS.forEach((t, i) => { x.font = faces[(i * 7) % 4]; x.fillText(t, 256 + 512 * Math.floor(i / 16), (i % 16) * 64 + 34, 480); });
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}
