import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode } from '../../data/schema';
import { grounded, scatter } from '../kit';
import type { Open } from '../types';

/** MRT and LRT exits: a sign post in the colour of the line. The smallest useful part, meant to be copied. */
const post = new THREE.BoxGeometry(0.9, 3, 0.22).translate(0, 1.5, 0), band = new THREE.BoxGeometry(0.94, 0.55, 0.26).translate(0, 2.55, 0);
const steel = grounded(new THREE.MeshLambertMaterial({ color: '#4a5258' })), paint = grounded(new THREE.MeshLambertMaterial({ color: '#ffffff' }));

const open: Open = ({ index }) => {
  const colours = LINE_COLOURS.map((c) => new THREE.Color(c));
  const nearest = (x: number, y: number) => index.stations.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
  return {
    rings: [600],
    block(spots) {
      const g = new THREE.Group();
      g.add(scatter(post, steel, spots), scatter(band, paint, spots, { shadow: false, colour: (s) => colours[lineOfCode(nearest(s.x, s.y).codes[0] ?? '')] }));
      return g;
    },
  };
};
export default open;
