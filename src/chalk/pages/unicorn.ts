import type { Pair } from '../layout';
import { arc, closed, curve, dot, loop, marks, moved, placed, puffs, ring, solid, stacked, star, type Line, type Piece } from './drawing';

const head = curve(
  [0.3, 2.76], [-0.2, 2.7], [-0.66, 2.36], [-1.06, 1.7], [-1.5, 1.0], [-2.0, 0.44], [-2.3, -0.02], [-2.16, -0.46], [-1.7, -0.62], [-1.24, -0.46], [-0.8, -0.2], [-0.2, -0.24], [-0.2, -0.24], [-0.3, -0.9], [-0.56, -1.6], [-0.9, -2.3], [-0.9, -2.3],
  [1.4, -2.3], [1.4, -2.3], [1.7, 0], [1.2, 1.8], [0.3, 2.76],
);

function hornWithDonut(): Piece[] {
  const middle: Pair = [-0.94, 3.38], turn = 0.52, tilted = (line: Line) => placed(line, { at: middle, turn });
  const drip = tilted(curve([-1, 0.1], [-0.62, -0.04], [-0.4, -0.2], [-0.18, 0], [0.08, -0.26], [0.32, -0.04], [0.56, -0.18], [1, 0.1]));
  return [
    solid(closed([-0.9, 2.0], [-1.14, 3.3], [-0.56, 3.6], [0.14, 2.7])),
    solid(tilted(arc([0, 0], [0.84, 0.56])), drip),
    solid(tilted([...arc([0, 0.2], [0.21, 0.08], Math.PI, Math.PI * 2), [0, 1.02], [-0.21, 0.2]])),
    marks(...([[-0.5, 0.2], [0.42, 0.34], [0.52, 0.06]] as Pair[]).flatMap(at => dot(tilted([at])[0], 0.05))),
  ];
}

function lock(index: number): Piece {
  const at: Pair = [index * 0.06, -index * 0.98];
  const start: Pair = [index ? 0.74 : 0.24, 2.8];
  const edge = curve(start, start, [0.86, 2.94], [1.42, 2.62], [1.86, 2.28], [2.36, 2.5], [2.36, 2.5], [2.24, 1.92], [1.8, 1.5], [1.26, 1.44], [0.8, 1.76], [0.8, 1.76], start);
  return solid(placed(edge, { at }), placed(curve([0.3, 2.36], [0.9, 2.3], [1.4, 1.98], [1.86, 1.9], [2.36, 2.5]), { at }));
}

function face(): Piece[] {
  return [
    solid(head, curve([-1.7, 1.2], [-1.3, 0.6], [-1.2, 0.0], [-1.4, -0.8])),
    solid(ring([-0.46, 0.44], 0.25)),
    solid(loop([-0.96, 1.4], [-0.7, 1.74], [-0.42, 1.5], [-0.44, 1.1], [-0.76, 1.0])),
    marks(...dot([-0.76, 1.5], 0.14), ...dot([-1.94, 0.08], 0.06), arc([-1.74, -0.2], [0.26, 0.14], Math.PI * 1.1, Math.PI * 1.95)),
    solid(curve([-0.16, 2.72], [-0.16, 2.72], [-0.34, 2.3], [-0.24, 1.9], [0.1, 1.5], [0.1, 1.5], [0.2, 2.0], [0.5, 2.5], [0.5, 2.5], [-0.16, 2.72])),
    solid(curve([0.02, 2.5], [0.02, 2.5], [0.06, 3.1], [0.5, 3.6], [0.5, 3.6], [0.78, 3.0], [0.62, 2.4], [0.62, 2.4], [0.02, 2.5])),
  ];
}

const cloud = closed(...puffs(0.34, [-1.0, -0.4], [-0.86, 0.02], [-0.3, 0.3], [0.4, 0.2], [0.86, -0.04], [1.0, -0.4]));

export function unicorn(): Line[] {
  return stacked([
    ...hornWithDonut(), ...face(), ...[3, 2, 1, 0].map(lock),
    ...moved([solid(cloud)], { at: [0.4, -2.0] }), ...moved([solid(cloud)], { at: [-1.4, -2.03], grow: 0.92 }), ...moved([solid(cloud)], { at: [1.76, -2.11], grow: 0.72 }),
    ...moved([solid(star(5, 0.5))], { at: [-2.06, 2.4], grow: 0.4, turn: 0.2 }), ...moved([solid(star(5, 0.5))], { at: [1.9, 3.66], grow: 0.46, turn: -0.2 }),
    ...moved([solid(star(5, 0.5))], { at: [-4.6, 3.0], grow: 0.7 }), ...moved([solid(star(5, 0.5))], { at: [4.8, 2.2], grow: 0.8, turn: 0.3 }),
    ...moved([solid(cloud)], { at: [-5.2, -0.4], grow: 1.2 }), ...moved([solid(cloud)], { at: [5.2, -1.4], grow: 1.3 }),
  ]);
}
