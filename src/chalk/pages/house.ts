import type { Pair } from '../layout';
import { closed, corners, curve, dot, leaf, loop, marks, moved, placed, puffs, ribbon, ring, solid, stacked, type Line, type Piece } from './drawing';

const ground = -2.38;
const rectangle = (left: number, low: number, right: number, high: number) => closed([left, low], [left, high], [right, high], [right, low]);
function giraffe(): Piece[] {
  const head = curve([1.0, 2.4], [1.0, 2.4], [1.02, 2.94], [0.86, 3.16], [0.5, 3.02], [0.14, 3.02], [-0.04, 3.26], [0.14, 3.54], [0.6, 3.74], [0.96, 3.92], [1.36, 3.88], [1.6, 3.56], [1.62, 2.96], [1.62, 2.4], [1.62, 2.4], [1.0, 2.4]);
  return [
    marks(...[[0.98, 0.9], [1.34, 1.42]].map(([foot, top]) => corners([foot, 3.7], [top, 4.12]))), ...[0.9, 1.42].map(x => solid(ring([x, 4.2], 0.16))),
    leaf(curve([1.4, 3.74], [1.8, 3.92], [2.2, 3.8]), 0.18), solid(head, curve([0.5, 2.8], [0.62, 3.3], [0.42, 3.9]), loop([1.3, 3.02], [1.24, 3.3], [1.5, 3.44], [1.9, 3.3], [1.86, 2.98], [1.5, 2.88])),
    marks(...dot([0.16, 3.34], 0.05), ...dot([0.96, 3.56], 0.08)),
  ];
}

const chimney = [solid(rectangle(0.86, 1, 1.76, 2.5)), solid(rectangle(0.74, 2.34, 1.88, 2.7))];

function roof(): Piece[] {
  const edge = closed([0, 2.7], [-2.42, 0.62], [2.42, 0.62]);
  const course = (level: number, from: number) => puffs(0.22, ...Array.from({ length: 9 }, (_, index): Pair => [from - index * 0.72, level]));
  return [solid(edge, course(1.84, 2.88), course(1.16, 2.52)), solid(ring([0, 1.66], 0.42))];
}

const window = (x: number) => rectangle(x - 0.5, -0.78, x + 0.5, 0.4);
const paned = (x: number) => solid(window(x), corners([x, -1], [x, 1]), corners([x - 1, -0.19], [x + 1, -0.19]));

function childAtWindow(x: number): Piece[] {
  const head = curve([0.02, -0.78], [0.02, -0.78], [0.0, -0.36], [-0.06, -0.04], [-0.3, 0.14], [-0.62, 0.0], [-0.94, -0.16], [-1.14, -0.36], [-1.02, -0.56], [-0.74, -0.56], [-0.5, -0.46], [-0.54, -0.78], [-0.54, -0.78], [0.02, -0.78]);
  const child = [
    marks(...[-0.12, -0.34].flatMap(foot => [corners([foot, 0.06], [foot, 0.24]), ...dot([foot, 0.24], 0.07)])),
    leaf(curve([-0.06, -0.16], [0.18, -0.09], [0.42, -0.2]), 0.17), solid(head), marks(...dot([-0.42, -0.12], 0.07), ...dot([-0.92, -0.34], 0.045)),
  ];
  return [solid(window(x)), ...moved(child, { at: [x, 0] })];
}

function doorway(): Piece {
  const arch = curve([-0.9, ground], [-0.9, ground], [-0.9, -1.5], [-0.62, -1.02], [0, -0.82], [0.62, -1.02], [0.9, -1.5], [0.9, ground], [0.9, ground], [-0.9, ground]);
  const leg = (x: number) => ribbon(corners([x, -0.7], [x, -2.5]), share => 0.17 + 0.07 * Math.exp(-(((share - 0.45) / 0.09) ** 2)) + 0.05 * Math.max(0, share - 0.72) / 0.28, [0.72]);
  return solid(arch, ...stacked([leg(-0.42), leg(0.42)]));
}

function tulip(x: number, tall: number): Piece[] {
  const top = ground + tall;
  return [
    marks(corners([x, top], [x, ground])), leaf(curve([x, ground], [x + 0.1, ground + 0.34], [x + 0.36, ground + 0.6]), 0.16),
    solid(closed(...curve([x - 0.3, top + 0.5], [x - 0.3, top + 0.1], [x, top - 0.06], [x + 0.3, top + 0.1], [x + 0.3, top + 0.5]), [x + 0.14, top + 0.34], [x, top + 0.58], [x - 0.14, top + 0.34])),
  ];
}

const crown = closed(...puffs(0.34, [-0.5, 0], [-0.9, 0.7], [-0.6, 1.5], [0.2, 1.8], [0.9, 1.3], [0.9, 0.5], [0.5, 0]));
const tree = (x: number, grow: number) => moved([solid(rectangle(-0.2, 0, 0.2, 1)), solid(placed(crown, { at: [0, 0.9] }))], { at: [x, ground], grow });

const sun = marks(ring([-1.7, 3.5], 0.46), ...Array.from({ length: 9 }, (_, ray) => ray * Math.PI * 2 / 9).map(turn => corners(...[0.66, 0.86].map((far): Pair => [-1.7 + Math.cos(turn) * far, 3.5 + Math.sin(turn) * far]))));

export function house(): Line[] {
  return stacked([
    sun, ...tree(-5.1, 1.4), ...tree(4.4, 1), ...tree(5.75, 1.1), marks(corners([-6.8, ground], [6.8, ground])), ...giraffe(), ...chimney,
    solid(rectangle(-1.72, ground, 1.72, 0.8)), ...roof(), ...childAtWindow(-1.04), paned(1.04), doorway(),
    ...tulip(-2.24, 0.8), ...tulip(2.16, 0.56),
  ]);
}
