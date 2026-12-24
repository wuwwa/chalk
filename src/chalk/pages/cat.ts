import type { Pair } from '../layout';
import { arc, closed, corners, curve, dot, leaf, loop, marks, moved, puffs, ring, solid, stacked, strap, type Line, type Piece } from './drawing';

const ground = -2.38;

function cushion([x, y]: Pair, wide: number, tall: number, turn: number, ...pattern: Line[]): Piece[] {
  const edge = curve([-wide, tall], [-wide, tall], [-wide * 0.6, tall * 0.96], [0, tall], [wide * 0.6, tall * 0.96], [wide, tall], [wide, tall], [wide * 0.95, 0], [wide, -tall], [wide, -tall], [wide * 0.6, -tall * 0.96], [0, -tall], [-wide * 0.6, -tall * 0.96], [-wide, -tall], [-wide, -tall], [-wide * 0.95, 0], [-wide, tall]);
  return moved([solid(edge, ...pattern)], { at: [x, y], turn });
}

const stripes = (...places: number[]) => places.map(x => corners([x, -1], [x, 1]));
const wave = (level: number) => puffs(0.34, ...Array.from({ length: 9 }, (_, index): Pair => [-2.6 + index * 0.65, level]));
const spots = (...places: number[]) => places.map(x => ring([x, 0], 0.23));

function sleeper(): Piece[] {
  const body = curve([-1.4, 2.06], [-1.4, 2.06], [-1.3, 2.9], [-0.7, 3.5], [0.2, 3.66], [1.1, 3.3], [1.56, 2.6], [1.46, 2.1], [1.46, 2.1], [0, 2.0], [-1.4, 2.06]);
  const face = curve([-2.04, 3.56], [-2.04, 3.56], [-1.62, 3.26], [-1.18, 3.26], [-0.76, 3.56], [-0.76, 3.56], [-0.68, 3.0], [-0.7, 2.5], [-0.96, 2.08], [-1.4, 1.96], [-1.84, 2.08], [-2.1, 2.5], [-2.12, 3.0], [-2.04, 3.56]);
  const lids = [-1.72, -1.08].map(x => arc([x, 2.74], [0.17, 0.13], Math.PI, Math.PI * 2));
  return [
    strap(curve([0.9, 2.4], [0.94, 1.7], [0.86, 1.0], [0.74, 0.5], [0.92, -0.02]), 0.23, [0.56, 0.76]),
    solid(body, ...[-0.2, 0.42, 1.04].map(x => curve([x - 0.24, 4], [x - 0.2, 3.4], [x - 0.04, 2.76], [x - 0.04, 2.76], [x + 0.2, 3.3], [x + 0.24, 4]))), solid(face),
    marks(...lids, ...dot([-1.4, 2.5], 0.08)),
  ];
}

function dog(): Piece[] {
  const body = curve([-1.2, ground], [-1.2, ground], [-1.4, -1.6], [-1.0, -1.1], [0, -0.9], [1.6, -0.94], [2.3, -1.3], [2.5, -1.9], [2.4, ground], [2.4, ground], [-1.2, ground]);
  const face = loop([-2.5, -1.8], [-2.2, -1.3], [-1.6, -0.94], [-0.9, -1.1], [-0.6, -1.7], [-0.9, -2.2], [-1.7, -2.36], [-2.34, -2.24]);
  const ear = loop([-1.0, -0.98], [-0.5, -1.1], [-0.3, -1.7], [-0.6, -2.1], [-0.9, -1.7]);
  return [
    solid(body, loop([1.0, -0.8], [0.9, -1.3], [1.4, -1.6], [2.0, -1.4], [2.1, -0.8])), solid(closed(...arc([0.3, ground], [0.52, 0.5], 0, Math.PI)), corners([0.14, -3], [0.14, -2.16]), corners([0.48, -3], [0.48, -2.16])),
    solid(face), solid(ear), solid(ring([-1.5, -1.46], 0.27)), marks(...dot([-2.34, -1.6], 0.15), ...dot([-1.46, -1.38], 0.09), arc([-2.0, -2.0], [0.3, 0.14], 0, Math.PI)),
  ];
}

const lamp = moved([
  marks(corners([0, 0.3], [0, 4])), solid(closed([-0.6, 0], [-0.36, 0.4], [0.36, 0.4], [0.6, 0])), solid(closed([-0.95, 3.9], [-0.5, 5.2], [0.5, 5.2], [0.95, 3.9]), corners([-1, 4.3], [1, 4.3])),
], { at: [4.9, ground] });
const plant = moved([
  ...[-0.7, -0.35, 0, 0.35, 0.7].map(lean => leaf(curve([lean * 0.3, 0.9], [lean * 0.9, 2.0], [lean * 2, 2.9 - Math.abs(lean)]), 0.34)),
  solid(closed([-0.62, 1.0], [-0.44, 0], [0.44, 0], [0.62, 1.0])), solid(closed([-0.74, 0.8], [-0.74, 1.2], [0.74, 1.2], [0.74, 0.8])),
], { at: [-5, ground], grow: 1.1 });

export function cat(): Line[] {
  return stacked([
    marks(corners([-6.8, ground], [6.8, ground])), ...plant, ...lamp, ...dog(),
    ...cushion([0.3, -0.56], 1.9, 0.48, 0.02, ...stripes(-1.14, -0.38, 0.38, 1.14)), ...cushion([0.08, 0.24], 1.6, 0.48, -0.04, wave(-0.12)), ...cushion([0.2, 1.04], 1.8, 0.48, 0.03, ...spots(-1.24, -0.6, 0.04, 1.36)), ...cushion([0, 1.76], 1.5, 0.42, -0.03, ...stripes(-0.7, 0.14)),
    ...sleeper(),
  ]);
}
