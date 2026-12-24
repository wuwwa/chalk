import type { Pair } from '../layout';
import { arc, closed, curve, dot, marks, moved, placed, puffs, ribbon, ring, solid, stacked, star, type Line, type Piece } from './drawing';

const outline = curve(
  [-0.95, -0.5], [-0.95, -0.5], [-1.12, 0.1], [-0.98, 0.7], [-0.86, 1.2], [-0.86, 1.2], [-1.2, 1.18], [-1.7, 0.96], [-2.2, 1.0], [-2.44, 1.4], [-2.16, 1.86], [-1.56, 2.3], [-1.24, 2.8], [-0.8, 3.06], [-0.3, 3.04],
  [0.06, 2.7], [0.28, 2.1], [0.36, 1.4], [0.7, 0.98], [1.2, 0.94], [1.66, 0.76], [1.92, 0.3], [1.86, -0.3], [1.5, -0.7], [0.6, -0.78], [-0.4, -0.76], [-0.95, -0.5],
);

function horn(): Piece {
  const edge = closed([-1.3, 2.5], [-1.4, 4.28], [-0.36, 2.9]);
  return solid(edge, curve([-1.6, 3.06], [-1.0, 3.12], [-0.4, 3.4]), curve([-1.6, 3.46], [-1.1, 3.54], [-0.6, 3.8]));
}

function boot(x: number, sole: number): Piece[] {
  const at: Pair = [x, sole], foot = curve([-0.27, 0.8], [-0.27, 0.8], [-0.27, 0.5], [-0.44, 0.42], [-0.56, 0.22], [-0.5, 0], [-0.5, 0], [0.28, 0], [0.28, 0], [0.27, 0.8], [0.27, 0.8], [-0.27, 0.8]);
  return moved([solid(foot), solid(closed([-0.36, 0.7], [-0.36, 1.04], [0.36, 1.04], [0.36, 0.7]))], { at });
}

const leg = (x: number): Piece => solid(closed([x - 0.25, -0.4], [x - 0.25, -1.6], [x + 0.25, -1.6], [x + 0.25, -0.4]));
const liftedLeg = ribbon(curve([-0.6, -0.4], [-1.3, -0.36], [-1.7, -0.56], [-1.78, -1.0]), share => 0.27 * Math.sqrt(1 - Math.max(0, 1 - share / 0.16) ** 2));

const tail = solid(curve([1.7, 0.6], [1.7, 0.6], [2.06, 1.0], [2.48, 0.84], [2.58, 0.2], [2.36, -0.4], [2.6, -1.1], [2.6, -1.1], [2.02, -0.94], [1.76, -0.3], [1.7, 0.2], [1.7, 0.6], [1.7, 0.6]));

function lock(at: Pair, grow: number): Piece {
  const edge = curve([0, 0], [0, 0], [0.5, 0.16], [0.96, -0.08], [1.3, -0.24], [1.66, -0.04], [1.66, -0.04], [1.56, -0.56], [1.1, -0.96], [0.5, -1.0], [0.1, -0.8], [0.1, -0.8], [0, 0]);
  return solid(placed(edge, { at, grow }));
}

const mane = [lock([0.16, 1.7], 0.82), lock([0.02, 2.42], 0.92), lock([-0.3, 3.1], 1)];
const forelock = solid(curve([-0.3, 3.16], [-0.3, 3.16], [-0.86, 3.12], [-1.1, 2.72], [-1.02, 2.3], [-1.02, 2.3], [-0.7, 2.5], [-0.34, 2.76], [-0.3, 3.16], [-0.3, 3.16]));
const ear = solid(curve([-0.42, 2.9], [-0.42, 2.9], [-0.4, 3.4], [-0.1, 3.76], [-0.1, 3.76], [0.16, 3.36], [0.1, 2.9], [0.1, 2.9], [-0.42, 2.9]));

const face = [
  marks(...dot([-1.22, 1.98], 0.13), ...dot([-2.1, 1.54], 0.05), arc([-1.96, 1.28], [0.22, 0.12], Math.PI * 1.1, Math.PI * 1.95)),
  solid(ring([-0.68, 1.62], 0.24)),
];

const drop = (at: Pair, turn: number) => moved([solid(curve([0, 0.36], [0, 0.36], [-0.2, 0], [0, -0.2], [0.2, 0], [0, 0.36], [0, 0.36]))], { at, turn });
const cloud = closed(...puffs(0.34, [-1.0, -0.4], [-0.86, 0.02], [-0.3, 0.3], [0.4, 0.2], [0.86, -0.04], [1.0, -0.4]));
const puddle = solid(arc([0.42, -2.12], [2.06, 0.3]));
const sparkle = (at: Pair, grow: number, turn: number) => moved([solid(star(5, 0.5))], { at, grow, turn });

export function unicorn(): Line[] {
  return stacked([
    puddle, tail, leg(0.44), ...boot(0.44, -2.15), leg(1.42), ...boot(1.42, -2.18), leg(-0.54), ...boot(-0.54, -2.18),
    solid(outline, curve([-1.76, 2.4], [-1.6, 1.8], [-1.62, 1.3], [-1.78, 0.8])), ...face, liftedLeg, ...boot(-1.78, -1.66), horn(), ear, ...mane, forelock,
    ...drop([-2.24, -2.22], 0.3), ...moved([solid(cloud)], { at: [1.66, 3.72], grow: 0.86 }), ...drop([2.02, 2.7], 0),
    ...sparkle([-4.6, 3.0], 0.7, 0), ...sparkle([4.8, 2.2], 0.8, 0.3), ...moved([solid(cloud)], { at: [-5.2, -0.4], grow: 1.2 }), ...moved([solid(cloud)], { at: [5.2, -1.4], grow: 1.3 }),
  ]);
}
