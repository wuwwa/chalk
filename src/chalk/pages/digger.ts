import type { Pair } from '../layout';
import { arc, closed, corners, curve, dot, leaf, loop, marks, moved, puffs, ribbon, ring, solid, stacked, type Line, type Piece } from './drawing';

const ground = -2.38;

function tracks(): Piece[] {
  const belt = loop([-0.7, ground], [-1.0, -2.01], [-0.7, -1.64], [0.8, -1.64], [2.2, -1.64], [2.5, -2.01], [2.2, ground], [0.8, ground]);
  return [solid(belt), ...[-0.5, 0.34, 1.16, 2.0].map(x => solid(ring([x, -2.01], 0.23)))];
}

function driver(): Piece[] {
  return [
    solid(loop([0.4, -0.7], [0.7, -0.12], [1.4, 0.04], [2.1, -0.12], [2.4, -0.7], [1.4, -1.2])),
    solid(curve([1.72, 0.66], [1.72, 0.66], [1.86, 0.3], [1.72, -0.06], [1.3, -0.16], [0.86, -0.08], [0.74, 0.16], [0.84, 0.36], [0.92, 0.66], [0.92, 0.66], [1.72, 0.66])),
    solid(loop([1.56, 0.6], [1.86, 0.5], [1.96, 0.1], [1.78, -0.14], [1.58, 0.1])),
    solid(closed(...arc([1.38, 0.66], [0.46, 0.5], 0, Math.PI), [0.84, 0.66])),
    marks(...dot([0.8, 0.24], 0.09), ...dot([1.24, 0.4], 0.07), arc([1.2, 0.08], [0.17, 0.1], Math.PI * 1.1, Math.PI * 1.9)),
  ];
}

function cab(): Piece[] {
  const base = curve([-0.62, -1.6], [-0.62, -1.6], [-0.62, -0.88], [-0.5, -0.72], [-0.5, -0.72], [2.3, -0.72], [2.3, -0.72], [2.54, -0.94], [2.54, -1.4], [2.34, -1.6], [2.34, -1.6], [-0.62, -1.6]);
  const shell = curve([0.46, -0.72], [0.46, -0.72], [0.54, 1.3], [0.7, 1.56], [0.7, 1.56], [2.1, 1.56], [2.1, 1.56], [2.28, 1.3], [2.3, -0.72], [2.3, -0.72], [0.46, -0.72]);
  const glass = closed([0.7, -0.46], [0.76, 1.3], [2.04, 1.3], [2.06, -0.46]);
  return [solid(closed(...arc([1.4, 1.56], [0.24, 0.34], 0, Math.PI))), solid(shell), solid(glass, ...stacked(moved(driver(), { at: [0.2, 0.02], grow: 0.86 }))), solid(base, corners([1.56, -2], [1.56, 0]), corners([0.42, -2], [0.42, 0]))];
}

function arm(): Piece[] {
  const boom = ribbon(curve([-0.12, -1.0], [-0.02, 0.6], [-0.12, 2.2], [-0.5, 3.72]), share => 0.34 - 0.08 * share);
  const stick = ribbon(curve([-0.5, 3.72], [-0.84, 2.6], [-1.04, 1.1]), 0.22);
  return [boom, stick, solid(ring([-0.5, 3.74], 0.42)), marks(...dot([-0.5, 3.74], 0.14))];
}

function flower(): Piece[] {
  const head: Pair = [-1.82, 2.8], turns = Array.from({ length: 6 }, (_, petal) => Math.PI / 2 - petal * Math.PI * 2 / 5);
  const edge = turns.map((turn): Pair => [head[0] + Math.cos(turn) * 0.4, head[1] + Math.sin(turn) * 0.4]);
  return [
    marks(curve([-1.82, 2.6], [-1.88, 1.8], [-1.8, 0.9])), leaf(curve([-1.86, 1.36], [-2.14, 1.62], [-2.54, 1.62]), 0.18), leaf(curve([-1.86, 1.5], [-1.66, 1.86], [-1.36, 1.9]), 0.16),
    solid(closed(...puffs(0.62, ...edge)), ...edge.map(point => corners(head, point))), solid(ring(head, 0.27)),
  ];
}

function bucket(): Piece[] {
  const scoop = curve([-2.54, 0.8], [-2.54, 0.8], [-2.5, 0.1], [-2.04, -0.3], [-1.3, -0.16], [-0.76, 0.8], [-0.76, 0.8], [-2.54, 0.8]);
  return [solid(closed(...puffs(0.3, [-2.44, 0.76], [-2.14, 1.0], [-1.5, 1.06], [-1.0, 0.76]))), solid(scoop, curve([-3, 0.5], [-1.8, 0.4], [-0.6, 0.5]))];
}

const pot = [
  solid(closed([-2.36, -1.4], [-2.2, ground], [-1.5, ground], [-1.34, -1.4])),
  solid(closed([-2.5, -1.44], [-2.5, -1.08], [-1.2, -1.08], [-1.2, -1.44])),
];

const cone = (x: number) => moved([solid(closed([-0.5, 0.2], [-0.12, 1.5], [0.12, 1.5], [0.5, 0.2]), corners([-1, 0.6], [1, 0.6]), corners([-1, 1.06], [1, 1.06])), solid(closed([-0.75, 0], [-0.75, 0.26], [0.75, 0.26], [0.75, 0]))], { at: [x, ground], grow: 1.1 });

export function digger(): Line[] {
  return stacked([marks(corners([-6.8, ground], [6.8, ground])), ...arm(), ...flower(), ...bucket(), ...cab(), ...tracks(), ...pot, ...cone(-4.2), ...cone(-6), ...cone(4.6)]);
}
