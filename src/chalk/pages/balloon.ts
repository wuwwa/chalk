import type { Pair } from '../layout';
import { arc, both, closed, corners, curve, dot, joined, loop, marks, moved, puffs, solid, stacked, type Line, type Piece } from './drawing';

const side: Pair[] = [[0, 4.24], [0.95, 4.08], [1.8, 3.5], [2.34, 2.66], [2.45, 1.85], [2.2, 1.08], [1.58, 0.42], [0.78, -0.12]];
const seams = [0.2, 0.6], points = [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1];
const seam = (share: number) => curve(...side.map(([x, y]): Pair => [x * share, y]));
const outline = loop(...side.slice(0, -1), side[7], side[7], [-0.78, -0.12], [-0.78, -0.12], ...side.slice(1, -1).reverse().map(([x, y]): Pair => [-x, y]));

function halfAt(level: number) {
  const edge = seam(1), below = edge.findIndex(([, y], index) => index > 0 && y <= level), [ax, ay] = edge[below - 1], [bx, by] = edge[below];
  return ax + (bx - ax) * (ay - level) / (ay - by);
}

const zigzag = (level: number, rise: number) => corners(...points.map((share, index): Pair => {
  const y = level + (index % 2 ? rise : 0) - 0.3 * Math.sqrt(1 - share * share);
  return [halfAt(y) * share * (Math.abs(share) === 1 ? 1.05 : 1), y];
}));

function envelope(): Piece {
  const crown = curve([-2, 3.5], [-0.9, 3.72], [0, 3.6], [0.9, 3.72], [2, 3.5]), cuff = curve([-2, 0.6], [-0.9, 0.34], [0, 0.27], [0.9, 0.34], [2, 0.6]);
  return solid(outline, ...stacked([
    marks(...seams.flatMap(share => both(seam(share))), zigzag(2.6, 0.5), zigzag(1.4, 0.5)),
    joined(closed(...crown, [2, 5], [-2, 5]), crown),
    joined(closed(...cuff, [2, -1], [-2, -1]), cuff),
  ]));
}

function pig(): Piece[] {
  const ear = curve([-0.62, 0.1], [-0.62, 0.1], [-0.7, 0.46], [-0.6, 0.8], [-0.6, 0.8], [-0.26, 0.76], [-0.02, 0.5], [-0.02, 0.5], [-0.62, 0.1]);
  return moved([
    ...both(ear).map(line => solid(line)), solid(arc([0, 0], [0.68, 0.6])), solid(arc([0.08, -0.22], [0.33, 0.25])),
    marks(...dot([-0.08, -0.2], 0.05), ...dot([0.24, -0.2], 0.05), ...dot([-0.3, 0.12], 0.075), ...dot([0.46, 0.12], 0.075)),
  ], { at: [-0.08, -1.02], turn: -0.06 });
}

function wave(): Piece[] {
  const arm = curve([0.66, -1.6], [0.66, -1.6], [0.9, -1.24], [1.12, -0.74], [1.32, -0.56], [1.52, -0.68], [1.48, -0.94], [1.2, -1.6], [1.2, -1.6], [0.66, -1.6]);
  const hankie = curve([1.4, -0.66], [1.4, -0.66], [1.66, -0.2], [1.98, -0.16], [2.4, 0.1], [2.4, 0.1], [2.42, -0.32], [2.58, -0.74], [2.58, -0.74], [2.14, -0.88], [1.86, -0.72], [1.4, -0.66], [1.4, -0.66]);
  return [solid(hankie), solid(arm)];
}

function basket(): Piece[] {
  const body = closed([-0.98, -1.6], [-0.8, -2.4], [0.8, -2.4], [0.98, -1.6]);
  const rim = loop([-0.9, -1.42], [0, -1.42], [0.9, -1.42], [1.18, -1.46], [1.18, -1.74], [0.9, -1.78], [0, -1.78], [-0.9, -1.78], [-1.18, -1.74], [-1.18, -1.46]);
  return [solid(body, corners([-0.32, -1.5], [-0.27, -2.5]), corners([0.32, -1.5], [0.27, -2.5])), solid(rim)];
}

const sparrow = [
  solid(curve([-0.56, 0.3], [-0.56, 0.3], [-0.2, 0.18], [0.02, 0.46], [0.3, 0.46], [0.42, 0.2], [0.34, -0.14], [0.06, -0.28], [-0.26, -0.14], [-0.56, 0.3], [-0.56, 0.3])),
  solid(closed([0.35, 0.46], [0.9, 0.18], [0.37, -0.1])),
  marks(...dot([0.12, 0.22], 0.055)),
];
const heap = puffs(0.36, [-0.62, -0.5], [-0.66, 0], [-0.16, 0.34], [0.42, 0.1], [0.62, -0.5]);
const drift = puffs(0.32, [-0.9, -0.3], [-0.6, 0.1], [0.02, 0.26], [0.56, 0.02], [0.9, -0.3]);
const cloud = (edge: Line) => solid(closed(...edge));

export function balloon(): Line[] {
  return stacked([
    marks(...both(corners([0.76, -0.1], [1.06, -1.5]))),
    envelope(), ...pig(), ...wave(), ...basket(),
    ...moved(sparrow, { at: [-2.04, -1.1], grow: 0.95 }), ...moved([cloud(heap)], { at: [-1.84, -1.86] }), ...moved([cloud(drift)], { at: [1.86, -2.0], grow: 0.72 }),
    ...moved([cloud(drift)], { at: [-5.2, 2.6], grow: 1.4 }), ...moved([cloud(heap)], { at: [5.3, -0.9], grow: 1.5 }),
  ]);
}
