import type { Pair } from '../layout';
import { both, closed, corners, curve, dot, leaf, loop, marks, moved, puffs, ring, solid, stacked, type Line, type Piece } from './drawing';

const outline = curve([0, 3.42], [-0.7, 3.5], [-1.22, 3.78], [-1.64, 4.2], [-1.64, 4.2], [-1.78, 3.5], [-1.76, 2.6], [-1.92, 1.6], [-1.98, 0.4], [-1.66, -0.7], [-0.96, -1.5], [0, -1.72], [0.96, -1.5], [1.66, -0.7], [1.98, 0.4], [1.92, 1.6], [1.76, 2.6], [1.78, 3.5], [1.64, 4.2], [1.64, 4.2], [1.22, 3.78], [0.7, 3.5], [0, 3.42]);

function body(): Piece {
  const brow = curve([-2, 3.5], [-1.2, 3.42], [-0.5, 3.34], [0, 2.98], [0.5, 3.34], [1.2, 3.42], [2, 3.5]);
  const collar = curve([-2.4, 1.3], [-1.2, 1.62], [0, 1.36], [1.2, 1.62], [2.4, 1.3]);
  const bands = [0.7, 0.02, -0.68].map(level => puffs(0.24, [2.4, level], [1.6, level], [0.8, level], [0, level], [-0.8, level], [-1.6, level], [-2.4, level]));
  return solid(outline, brow, collar, ...bands);
}

function wing(): Piece {
  const edge = curve([1.88, 1.9], [1.42, 1.3], [1.16, 0.3], [1.3, -0.6], [1.74, -1.1], [1.74, -1.1], [2.02, -0.3], [2.06, 0.6], [2.0, 1.4], [1.88, 1.9], [1.88, 1.9]);
  return solid(edge, curve([1, 0.8], [1.5, 0.5], [2.2, 0.8]), curve([1, 0.05], [1.5, -0.25], [2.2, 0.05]));
}

function shelteringWing(): Piece {
  const feathers = puffs(0.42, [-0.16, 0.06], [-0.88, -0.04], [-1.64, -0.04], [-2.36, 0.08]);
  const edge = [...curve([-2.36, 0.08], [-2.26, 1.0], [-1.86, 1.9], [-1.86, 1.9], [-1.2, 1.56], [-0.5, 0.92], [-0.16, 0.06]), ...feathers];
  return solid(edge, curve([-0.88, -0.1], [-0.92, 0.4], [-1.08, 0.86]), curve([-1.64, -0.1], [-1.68, 0.4], [-1.66, 0.86]), curve([-2.6, 0.92], [-1.66, 0.86], [-1.08, 0.86], [-0.3, 1.06]));
}

function owlet(): Piece[] {
  const middle = -1.06;
  return [
    solid(loop([middle - 0.86, -0.6], [middle, 0.3], [middle + 0.86, -0.6], [middle + 0.72, -1.4], [middle, -1.82], [middle - 0.72, -1.4])),
    ...[-0.36, 0.36].map(x => solid(ring([middle + x, -0.8], 0.33))),
    marks(...[-0.32, 0.4].flatMap(x => dot([middle + x, -0.78], 0.12))),
    solid(closed([middle - 0.26, -0.98], [middle + 0.26, -0.98], [middle, -1.5])),
  ];
}

const eyes = [
  ...both(ring([0.8, 2.52], 0.6)).map(line => solid(line)),
  marks(corners([-1.4, 2.52], [-0.2, 2.52]), ...dot([-0.92, 2.32], 0.17), curve([0.46, 2.56], [0.62, 2.4], [0.8, 2.34], [0.98, 2.4], [1.14, 2.56])),
  solid(curve([-0.27, 2.22], [0, 2.4], [0.27, 2.22], [0, 1.6], [0, 1.6], [-0.27, 2.22])),
];
const toes = [0.36, 0.74, 1.12].map(x => solid(loop([x - 0.18, -1.6], [x, -1.4], [x + 0.18, -1.6], [x + 0.16, -1.92], [x, -2.02], [x - 0.16, -1.92])));

function branch(): Piece {
  return solid(curve([-6.6, -1.8], [-6.4, -1.6], [-4, -1.7], [-2, -1.66], [0, -1.72], [2, -1.64], [4, -1.74], [6.4, -1.58], [6.6, -1.8], [6.4, -2.06], [4, -2.2], [2, -2.12], [0, -2.2], [-2, -2.12], [-4, -2.18], [-6.4, -2.04], [-6.6, -1.8]));
}

const leafAt = (at: Pair, turn: number) => moved([leaf(curve([0, 0], [0.5, 0.06], [1, 0]), 0.24)], { at, turn });

export function owl(): Line[] {
  return stacked([
    solid(ring([0, 1.95], 2.36)), body(), ...eyes, wing(),
    ...leafAt([2.1, -1.7], 1.1), ...leafAt([-2.2, -1.7], 1.9), ...leafAt([-4.4, -1.7], 1.2), ...leafAt([4.3, -1.7], 2.0), ...leafAt([5.4, -1.7], 1.0),
    branch(), ...toes, ...owlet(), shelteringWing(),
  ]);
}
