import { arc, blade, closed, curve, dot, joined, loop, marks, moved, puffs, ring, solid, stacked, type Line, type Piece } from './drawing';

const outline = curve([1.4, 1.06], [0.7, 1.84], [-0.3, 2.2], [-1.3, 1.92], [-2.0, 1.25], [-2.24, 0.72], [-2.0, 0.18], [-1.3, -0.5], [-0.3, -0.8], [0.7, -0.46], [1.4, 0.36], [1.4, 0.36], [1.4, 1.06]);

function tail(): Piece {
  const edge = curve([1.2, 0.98], [1.72, 1.5], [2.28, 2.02], [2.58, 1.8], [2.44, 1.2], [2.2, 0.71], [2.44, 0.2], [2.58, -0.42], [2.28, -0.64], [1.72, -0.1], [1.2, 0.42], [1.2, 0.42], [1.2, 0.98]);
  return solid(edge, curve([1.2, 0.9], [1.8, 1.06], [2.6, 1.42]), curve([1.2, 0.5], [1.8, 0.36], [2.6, 0.0]));
}

function topFin(): Piece {
  const edge = curve([-1.0, 1.7], [-0.8, 2.5], [-0.2, 3.0], [0.6, 2.94], [1.16, 2.5], [1.16, 2.5], [0.86, 2.1], [0.8, 1.5], [0.8, 1.5], [-1.0, 1.7]);
  return solid(edge, curve([-0.44, 1.9], [-0.34, 2.5], [-0.12, 3.2]), curve([0.16, 1.9], [0.26, 2.4], [0.6, 3.1]));
}

function body(): Piece {
  const rows: [number, number[]][] = [[0.42, [1.72, 0.98, 0.24]], [-0.1, [1.44, 0.66, -0.12]], [-0.62, [1.1, 0.34]]];
  const scales = rows.flatMap(([x, levels]) => levels.map(y => solid(arc([x, y], [0.5, 0.42]))));
  const gill = curve([-0.8, 2.6], [-0.52, 1.7], [-0.46, 0.7], [-0.62, -0.1], [-1.0, -1]);
  const belly = curve([-1, -0.16], [-0.3, -0.26], [0.5, -0.1], [1.6, 0.3]);
  const wrist = curve([0.96, 2], [0.72, 1.3], [0.66, 0.6], [0.82, -0.6]);
  return solid(outline, ...stacked([...scales, joined(closed(...belly, [1.6, -2], [-1, -2]), belly), joined(closed(...gill, [-3, -1], [-3, 2.6]), gill), joined(closed(...wrist, [2, -0.6], [2, 2]), wrist)]));
}

const face = [
  solid(loop([-2.16, 0.72], [-2.34, 1.0], [-2.6, 0.94], [-2.48, 0.72], [-2.6, 0.5], [-2.34, 0.44])),
  solid(ring([-1.36, 1.2], 0.44)),
  marks(...dot([-1.45, 1.36], 0.18), curve([-1.8, 0.3], [-1.56, 0.2], [-1.32, 0.28], [-1.2, 0.46])),
];
const bellyFin = solid(curve([-0.74, -0.6], [-0.62, -1.08], [-0.2, -1.4], [0.24, -1.44], [0.4, -1.2], [0.24, -0.9], [0.28, -0.5], [0.28, -0.5], [-0.74, -0.6]));

const baby = [
  solid(curve([0.02, 0.02], [0.7, 0.44], [0.7, 0.44], [0.6, 0.02], [0.7, -0.4], [0.7, -0.4], [0.02, 0.02], [0.02, 0.02])),
  solid(loop([-0.62, 0.02], [-0.34, 0.34], [0.02, 0.28], [0.24, 0.02], [0.02, -0.24], [-0.34, -0.32])),
  marks(...dot([-0.34, 0.1], 0.08)),
];

const weed = (x: number, tall: number, lean: number) => blade(curve([x, -2.4], [x + lean, -2.3 + tall * 0.33], [x - lean * 0.6, -2.3 + tall * 0.7], [x - lean * 0.2, -2.3 + tall]), 0.24);

function seabed(): Piece[] {
  const sand = curve([-6.8, -2.2], [-4, -2.06], [-1.6, -2.16], [0.4, -2.02], [2.4, -2.14], [4.6, -2.0], [6.8, -2.16]);
  const shell = closed([-0.36, 0], ...puffs(0.3, [-0.62, 0.42], [-0.3, 0.72], [0.02, 0.76], [0.34, 0.68], [0.6, 0.36]), [0.3, 0]);
  return [
    ...moved([solid(shell)], { at: [1.2, -2.24], turn: 0.1 }),
    joined(closed(...sand, [6.8, -3], [-6.8, -3]), sand),
  ];
}

export function fish(): Line[] {
  return stacked([
    weed(-2.24, 1.9, 0.1), weed(-1.62, 1.15, -0.12), weed(2.24, 1.6, -0.1), weed(-5.4, 2.6, 0.18), weed(-4.2, 1.6, -0.14), weed(5.0, 2.2, 0.16),
    tail(), topFin(), bellyFin, body(), ...face, ...seabed(),
    marks(ring([-2.36, 1.52], 0.2), ring([-2.12, 2.16], 0.28)),
    solid(ring([-1.66, 3.36], 0.88)), ...moved(baby, { at: [-1.7, 3.32], turn: 0.3, grow: 0.94 }),
    ...moved(baby, { at: [4.4, 3.0], grow: 1.3 }), ...moved(baby, { at: [5.7, 1.7], grow: 1.3, turn: 0.1 }), marks(ring([-4.8, 1.9], 0.3)),
  ]);
}
