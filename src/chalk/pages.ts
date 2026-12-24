import type { Dab } from './trace';
import type { Pair } from './layout';
import { resampled, rounded } from './lesson';
import { ChalkLine } from './line';
import { smoothWhite } from './makes';

export interface Page { name: string; low: Pair; high: Pair; lines: readonly Pair[][] }

const press = 0.5, wobble = 0.014, curveSteps = 8;

const curve = (...points: Pair[]) => rounded(points);
const loop = (...points: Pair[]) => rounded([...points, ...points.slice(0, 3)]).slice(curveSteps, -curveSteps);
const corners = (...points: Pair[]) => resampled(points);
const flipped = (line: Pair[]) => line.map(([x, y]): Pair => [-x, y]);
const both = (line: Pair[]) => [line, flipped(line)];
const arc = ([x, y]: Pair, [wide, tall]: Pair, from = 0, to = Math.PI * 2) => Array.from({ length: 49 }, (_, step): Pair => {
  const turn = from + (to - from) * step / 48;
  return [x + Math.cos(turn) * wide, y + Math.sin(turn) * tall];
});
const ring = (centre: Pair, radius: number) => arc(centre, [radius, radius]);
const moved = (line: Pair[], [x, y]: Pair, grown = 1) => line.map(([px, py]): Pair => [x + px * grown, y + py * grown]);

const cloud = loop([-0.95, -0.32], [-1.12, 0], [-0.8, 0.2], [-0.6, 0.18], [-0.5, 0.5], [-0.08, 0.6], [0.22, 0.34], [0.36, 0.32], [0.62, 0.42], [0.84, 0.16], [1.1, 0.04], [1.04, -0.3], [0.5, -0.36], [-0.4, -0.36]);

function balloon(): Pair[][] {
  const edge: Pair[] = [[0, 4.2], [0.95, 4.02], [1.8, 3.45], [2.33, 2.62], [2.42, 1.8], [2.18, 0.92], [1.62, 0.02], [1.02, -0.72], [0.56, -1.2]];
  const seam = (share: number) => rounded(edge.map(([x, y]): Pair => [x * share, y]));
  const across = (level: number, half: number, sag: number) => arc([0, level], [half, sag], Math.PI, Math.PI * 2);
  return [
    ...both(seam(1)), ...both(seam(0.62)), ...both(seam(0.2)),
    across(2.86, 2.24, 0.34), across(1.42, 2.36, 0.4), across(-1.2, 0.56, 0.1), arc([0, -1.2], [0.56, 0.07], 0, Math.PI),
    ...both(corners([0.46, -1.3], [0.5, -1.86])),
    loop([-0.62, -1.88], [0, -1.9], [0.62, -1.88], [0.64, -2.04], [0, -2.06], [-0.64, -2.04]),
    curve([-0.55, -2.06], [-0.48, -2.5], [-0.36, -2.6], [0, -2.62], [0.36, -2.6], [0.48, -2.5], [0.55, -2.06]),
    moved(cloud, [-1.85, -1.55], 0.72), moved(cloud, [1.95, -1.05], 0.62), moved(cloud, [-4.7, 1.9]), moved(cloud, [4.9, 2.75], 1.15),
  ];
}

function fish(): Pair[][] {
  const scale = (x: number, y: number) => arc([x, y], [0.27, 0.3], Math.PI / 2, Math.PI * 1.5);
  const weed = (x: number, tall: number, lean: number) => curve([x - 0.17, -2.6], [x - 0.17 + lean, -2.6 + tall * 0.33], [x - 0.13 - lean, -2.6 + tall * 0.68], [x + lean, -2.6 + tall], [x + 0.15 - lean, -2.6 + tall * 0.68], [x + 0.17 + lean, -2.6 + tall * 0.33], [x + 0.17, -2.6], [x - 0.17, -2.6]);
  return [
    curve([1.34, 1.1], [0.7, 1.86], [-0.3, 2.2], [-1.3, 1.92], [-2.05, 1.25], [-2.4, 0.72], [-2.05, 0.18], [-1.3, -0.5], [-0.3, -0.8], [0.7, -0.46], [1.34, 0.32]),
    curve([1.34, 1.1], [1.75, 1.62], [2.3, 2.02], [2.5, 1.86], [2.3, 1.25], [2.12, 0.71], [2.3, 0.15], [2.5, -0.46], [2.3, -0.62], [1.75, -0.2], [1.34, 0.32]),
    curve([1.34, 1.1], [1.22, 0.71], [1.34, 0.32]), curve([1.55, 1.02], [1.95, 1.3], [2.24, 1.52]), curve([1.55, 0.4], [1.95, 0.12], [2.24, -0.1]),
    curve([-1.25, 1.95], [-0.85, 2.72], [-0.1, 3.02], [0.62, 2.72], [0.52, 2.36], [0.7, 1.86]), curve([-0.6, 2.18], [-0.38, 2.5], [-0.3, 2.78]), curve([0.02, 2.17], [0.16, 2.44], [0.18, 2.74]),
    curve([-0.7, -0.74], [-0.55, -1.2], [0.1, -1.36], [0.24, -1.1], [0.2, -0.7]),
    curve([-1.02, 1.98], [-0.72, 1.35], [-0.72, 0.1], [-1.02, -0.6]),
    curve([-0.42, 0.52], [0.1, 0.68], [0.48, 0.42], [0.36, 0.08], [-0.02, -0.06], [-0.42, 0.2]),
    ring([-1.55, 1.12], 0.32), ring([-1.62, 1.1], 0.13), curve([-2.24, 0.42], [-1.9, 0.38], [-1.62, 0.52]),
    scale(-0.1, 1.72), scale(0.42, 1.6), scale(-0.1, 1.12), scale(0.42, 1.0), scale(0.92, 1.3), scale(0.92, 0.7), scale(0.8, 0.1), scale(0.3, -0.36),
    ring([-2.2, 2.35], 0.17), ring([-1.95, 2.95], 0.25), ring([-2.25, 3.75], 0.36),
    weed(-1.9, 1.5, 0.12), weed(-1.35, 0.95, -0.1), weed(1.5, 1.05, 0.1), weed(2.1, 1.75, -0.12),
    weed(-5.2, 2.6, 0.18), weed(-4.4, 1.6, -0.14), weed(5.0, 2.2, 0.16), ring([4.4, 1.9], 0.3), ring([4.85, 2.7], 0.2), ring([-4.8, 1.6], 0.24),
  ];
}

function owl(): Pair[][] {
  const feather = (x: number, y: number) => arc([x, y], [0.3, 0.4], Math.PI, Math.PI * 2);
  const leaf = (at: Pair, turn: number) => {
    const shape = [loop([0, 0], [0.3, 0.22], [0.72, 0.2], [1.02, 0], [0.72, -0.2], [0.3, -0.22]), corners([0, 0], [0.78, 0])];
    return shape.map(line => line.map(([x, y]): Pair => [at[0] + x * Math.cos(turn) - y * Math.sin(turn), at[1] + x * Math.sin(turn) + y * Math.cos(turn)]));
  };
  return [
    curve([0, 3.42], [-0.7, 3.5], [-1.22, 3.78], [-1.62, 4.2], [-1.78, 3.5], [-1.76, 2.6], [-1.92, 1.6], [-1.98, 0.4], [-1.66, -0.7], [-0.96, -1.4], [0, -1.62], [0.96, -1.4], [1.66, -0.7], [1.98, 0.4], [1.92, 1.6], [1.76, 2.6], [1.78, 3.5], [1.62, 4.2], [1.22, 3.78], [0.7, 3.5], [0, 3.42]),
    ...both(ring([0.8, 2.58], 0.72)), ...both(ring([0.76, 2.56], 0.42)), ...both(ring([0.72, 2.56], 0.17)),
    loop([-0.2, 2.2], [0, 2.3], [0.2, 2.2], [0.12, 1.9], [0, 1.66], [-0.12, 1.9]),
    ...both(curve([1.86, 1.8], [1.36, 1.2], [1.12, 0.3], [1.28, -0.5], [1.66, -0.7])), ...both(curve([1.94, 0.72], [1.6, 0.52], [1.2, 0.72])), ...both(curve([1.92, -0.02], [1.6, -0.2], [1.17, 0])),
    ...both(curve([0, 1.42], [0.5, 1.5], [1.32, 1.62])),
    feather(-0.6, 1.1), feather(0, 1.1), feather(0.6, 1.1), feather(-0.3, 0.5), feather(0.3, 0.5), feather(-0.6, -0.1), feather(0, -0.1), feather(0.6, -0.1), feather(-0.3, -0.7), feather(0.3, -0.7),
    ...[-0.86, -0.62, -0.38, 0.38, 0.62, 0.86].map(x => loop([x - 0.11, -1.52], [x, -1.42], [x + 0.11, -1.52], [x + 0.1, -1.86], [x, -1.96], [x - 0.1, -1.86])),
    curve([-6.2, -1.52], [-4, -1.64], [-1.98, -1.62], [-0.98, -1.66]), curve([0.98, -1.66], [2, -1.6], [4, -1.72], [6.2, -1.56]),
    curve([-6.2, -1.98], [-4, -2.08], [-2, -2.04], [0, -2.1], [2, -2.04], [4, -2.14], [6.2, -2.02]),
    ...leaf([-2.0, -1.6], 2.0), ...leaf([2.15, -1.6], 1.15), ...leaf([-4.4, -1.6], 1.2), ...leaf([4.3, -1.68], 2.0), ...leaf([5.3, -2.06], -0.8),
    arc([4.5, 2.9], [0.85, 0.85], 0.9, 5.4), curve([5.03, 3.57], [4.62, 3.05], [4.7, 2.5], [5.04, 2.24]),
  ];
}

function house(): Pair[][] {
  const pane = (x: number, y: number, half: number) => [
    corners([x - half, y - half], [x - half, y + half], [x + half, y + half], [x + half, y - half], [x - half, y - half]), corners([x, y - half], [x, y + half]), corners([x - half, y], [x + half, y]),
  ];
  const flower = (x: number, tall: number) => {
    const y = -2.6 + tall;
    return [ring([x, y], 0.1), ...Array.from({ length: 5 }, (_, petal) => petal * Math.PI * 2 / 5 + 0.3).map(turn => ring([x + Math.cos(turn) * 0.22, y + Math.sin(turn) * 0.22], 0.125)), curve([x, y - 0.33], [x + 0.03, -2.4], [x, -2.6])];
  };
  return [
    corners([-1.75, 0.7], [-1.75, -2.6]), corners([1.75, 0.7], [1.75, -2.6]), corners([-6.2, -2.6], [6.2, -2.6]),
    corners([0, 3.0], [-2.3, 0.75], [-2.0, 0.48], [0, 2.42], [2.0, 0.48], [2.3, 0.75], [0, 3.0]),
    corners([0.95, 2.07], [0.95, 3.02], [1.5, 3.02], [1.5, 1.53]), corners([0.86, 3.02], [0.86, 3.24], [1.59, 3.24], [1.59, 3.02], [0.86, 3.02]),
    loop([1.1, 3.4], [0.95, 3.66], [1.16, 3.86], [1.4, 3.82], [1.52, 3.58], [1.4, 3.4]), loop([1.42, 3.98], [1.4, 4.28], [1.72, 4.4], [2.05, 4.3], [2.05, 4.02], [1.74, 3.9]),
    ring([0, 1.42], 0.36), corners([-0.36, 1.42], [0.36, 1.42]), corners([0, 1.06], [0, 1.78]),
    ...pane(-1.0, -0.02, 0.44), ...pane(1.0, -0.02, 0.44),
    curve([-0.46, -2.6], [-0.46, -1.7], [-0.4, -1.34], [0, -1.08], [0.4, -1.34], [0.46, -1.7], [0.46, -2.6]), ring([0.27, -1.9], 0.07), corners([-0.45, -1.5], [0.45, -1.5]),
    ...flower(-1.2, 0.78), ...flower(1.12, 0.92), ...flower(-2.2, 1.05), ...flower(2.25, 0.8),
    ring([-1.85, 3.5], 0.42), ...Array.from({ length: 9 }, (_, ray) => ray * Math.PI * 2 / 9).map(turn => corners([-1.85 + Math.cos(turn) * 0.54, 3.5 + Math.sin(turn) * 0.54], [-1.85 + Math.cos(turn) * 0.76, 3.5 + Math.sin(turn) * 0.76])),
    corners([-4.75, -2.6], [-4.7, -0.44]), corners([-4.2, -2.6], [-4.25, -0.44]), moved(cloud, [-4.5, 0.1], 1.5),
    corners([4.35, -2.6], [4.4, -1.2]), corners([4.85, -2.6], [4.8, -1.2]), loop([4.6, 1.7], [5.35, 0.4], [5.5, -0.6], [5.1, -1.2], [4.6, -1.25], [4.1, -1.2], [3.7, -0.6], [3.85, 0.4]), moved(cloud, [4.6, 3.1], 0.95),
  ];
}

const page = (name: string, lines: Pair[][]): Page => ({ name, low: [-2.6, -2.6], high: [2.6, 4.4], lines });
export const pages: readonly Page[] = [page('balloon', balloon()), page('fish', fish()), page('owl', owl()), page('house', house())];

export function dabsOf({ lines }: Page): Dab[] {
  return lines.flatMap((line, index) => {
    const unsteady = ([x, y]: Pair): Pair => [x + wobble * Math.sin(y * 3.1 + index), y + wobble * Math.sin(x * 2.7 + index * 1.7)];
    const [first, ...rest] = line.map(unsteady), drawn = new ChalkLine(first, index * 7.3, press, smoothWhite);
    return [...rest.flatMap(place => drawn.follow(place, 4, press, 1)), ...drawn.finish()];
  });
}
