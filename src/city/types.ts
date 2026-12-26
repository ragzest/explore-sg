import type * as THREE from 'three';
import type { Index, Sections } from '../data/schema';
import type { Context, Pose } from '../travel/types';

/** Things the base map draws until a part draws them better. */
export type Stock = 'trees' | 'viaducts' | 'trains';
export interface Source { name: string; publisher: string; url: string; licence: string; date: string; credit?: string }

/** public/city/<id>/manifest.json, written and checked by pipeline/city/common.py. */
export interface Manifest {
  id: string; name: string;
  /** Files of items, one per 1.5 km tile, named x_y. */
  tiles: string[];
  count: number; bytes: number;
  measured: string; estimated: string;
  sources: Source[];
  takes?: Stock[];
  /** x, y, x, y... A mapped building with one of these points inside is not drawn, because this part draws it. */
  replaces?: number[];
}

/** One placed thing. x east and y north in scene metres, heading in radians clockwise from north. */
export interface Spot { x: number; y: number; heading: number; kind: number; /** position in the tile's arrays */ i: number }

export interface City {
  readonly index: Index;
  /** The travel camera is active, so people see this from the street. */
  readonly riding: boolean;
  /** Phones and slow computers: draw less. */
  readonly lite: boolean;
  /** 0 by day, 1 at night. */
  readonly night: number;
  readonly eye: THREE.Vector3;
  /** The place people look at: the rider, or the middle of the map and how far off the camera is. */
  readonly focus: { x: number; y: number; distance: number };
  /** Whoever is out on the roads. */
  readonly rider: (Pose & { speed: number }) | null;
  /** The rider is in a road tunnel or an indoor bus interchange, out of the weather. */
  readonly covered: boolean;
  /** What the travel modes know about roads: drawn heights of the ground and flyovers. Pass it to network(). */
  readonly roads: Context;
  /** Where the camera looks, radians clockwise from north. */
  readonly facing: number;
  /** Where a part may play sound. Never open an AudioContext of your own. It can become null at any time, when the sound is switched off or the trip ends: stop your nodes then. */
  readonly speaker: { readonly audio: AudioContext; readonly out: AudioNode } | null;
  /** Address of a file in this part's own folder. */
  url(path: string): string;
  load(path: string): Promise<Sections>;
  /** Drawn height of the ground, in scene units. Changes with the map style, so do not store it. */
  ground(x: number, y: number): number;
  /** Puts a model on the ground at x, y and keeps it there when the hills are stretched. */
  stand<T extends THREE.Object3D>(o: T, x: number, y: number): T;
}

export interface Part {
  /** Distances in metres at which detail changes, nearest first. The last one is where the part stops being drawn. */
  rings?: number[];
  /** Builds one 500 m block. `lod` is the ring it falls in, 0 nearest. Coordinates inside are scene metres, not relative to the block. May wait for more files. */
  block?(spots: Spot[], tile: Sections, lod: number): THREE.Object3D | null | Promise<THREE.Object3D | null>;
  /** Always in the scene, whatever the distance. For the few things that show from across the island. */
  root?: THREE.Object3D;
  /** Every frame. Leave out unless something moves. */
  tick?(dt: number, time: number): void;
}
/** The default export of src/city/<id>/index.ts. */
export type Open = (city: City) => Part | Promise<Part>;
