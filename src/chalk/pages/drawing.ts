import type { Pair } from '../layout';
import { resampled, rounded } from '../lesson';

export type Line = Pair[];
export interface Piece { cover: Line; lines: Line[] }
interface Placing { at?: Pair; turn?: number; grow?: number; flips?: boolean }

const bendSteps = 8, shortest = 0.05, whole = Math.PI * 2;

export const curve = (...points: Pair[]): Line => rounded(points);
export const loop = (...points: Pair[]): Line => rounded([...points, ...points.slice(0, 3)]).slice(bendSteps, -bendSteps);
export const corners = (...points: Pair[]): Line => points;
export const closed = (...points: Pair[]): Line => [...points, points[0]];
export const arc = ([x, y]: Pair, [wide, tall]: Pair, from = 0, to = whole): Line => {
  const steps = Math.max(12, Math.ceil(Math.abs(to - from) * Math.max(wide, tall) / 0.07));
  const places = Array.from({ length: steps + 1 }, (_, step): Pair => {
    const turn = from + (to - from) * step / steps;
    return [x + Math.cos(turn) * wide, y + Math.sin(turn) * tall];
  });
  return Math.abs(to - from) === whole ? [...places.slice(0, -1), places[0]] : places;
};
export const ring = (centre: Pair, radius: number) => arc(centre, [radius, radius]);
export const dot = (centre: Pair, radius = 0.08): Line[] => radius > 0.1 ? [ring(centre, radius - 0.04), ...dot(centre, radius - 0.09)] : [ring(centre, Math.max(0.02, radius - 0.04))];

export function placed(line: Line, { at = [0, 0], turn = 0, grow = 1, flips = false }: Placing): Line {
  const cos = Math.cos(turn) * grow, sin = Math.sin(turn) * grow;
  return line.map(([alongside, y]): Pair => {
    const x = flips ? -alongside : alongside;
    return [at[0] + x * cos - y * sin, at[1] + x * sin + y * cos];
  });
}
export const star = (points: number, inner: number): Line => closed(...Array.from({ length: points * 2 }, (_, index): Pair => {
  const turn = Math.PI / 2 - index * Math.PI / points, far = index % 2 ? inner : 1;
  return [Math.cos(turn) * far, Math.sin(turn) * far];
}));
export const flipped = (line: Line) => placed(line, { flips: true });
export const both = (line: Line): Line[] => [line, flipped(line)];

function isInside([x, y]: Pair, edge: Line) {
  let inside = false;
  for (let index = 1; index < edge.length; index++) {
    const [ax, ay] = edge[index - 1], [bx, by] = edge[index];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function sharesWhereCut([ax, ay]: Pair, [bx, by]: Pair, edge: Line) {
  const shares: number[] = [], dx = bx - ax, dy = by - ay;
  for (let index = 1; index < edge.length; index++) {
    const [cx, cy] = edge[index - 1], [ex, ey] = edge[index], across = dx * (ey - cy) - dy * (ex - cx);
    if (across === 0) continue;
    const share = ((cx - ax) * (ey - cy) - (cy - ay) * (ex - cx)) / across, along = ((cx - ax) * dy - (cy - ay) * dx) / across;
    if (share > 0 && share < 1 && along >= 0 && along <= 1) shares.push(share);
  }
  return shares.sort((a, b) => a - b);
}

const lengthOf = (line: Line) => line.slice(1).reduce((sum, [x, y], index) => sum + Math.hypot(x - line[index][0], y - line[index][1]), 0);
const isSame = (a: Pair, b: Pair) => a[0] === b[0] && a[1] === b[1];
const isClosed = (line: Line) => isSame(line[0], line[line.length - 1]);

function rejoined(runs: Line[], line: Line) {
  const first = runs[0], last = runs[runs.length - 1];
  const meets = runs.length > 1 && isClosed(line) && isSame(first[0], line[0]) && isSame(last[last.length - 1], line[0]);
  return meets ? [[...last, ...first.slice(1)], ...runs.slice(1, -1)] : runs;
}

function cut(line: Line, edge: Line, keepsInside: boolean): Line[] {
  const runs: Line[] = [];
  let run: Line | null = null;
  for (let index = 1; index < line.length; index++) {
    const a = line[index - 1], b = line[index], stops = [0, ...sharesWhereCut(a, b, edge), 1];
    const at = (share: number): Pair => share === 0 ? a : share === 1 ? b : [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
    for (let stop = 1; stop < stops.length; stop++) {
      if (isInside(at((stops[stop - 1] + stops[stop]) / 2), edge) !== keepsInside) { run = null; continue; }
      if (!run) runs.push(run = [at(stops[stop - 1])]);
      run.push(at(stops[stop]));
    }
  }
  return rejoined(runs, line).filter(kept => lengthOf(kept) > shortest);
}

const boxOf = (line: Line) => {
  const across = line.map(([x]) => x), up = line.map(([, y]) => y);
  return { left: Math.min(...across), right: Math.max(...across), low: Math.min(...up), high: Math.max(...up) };
};
function areApart(line: Line, edge: Line) {
  const a = boxOf(line), b = boxOf(edge);
  return a.right < b.left || a.left > b.right || a.high < b.low || a.low > b.high;
}

export const within = (line: Line, edge: Line) => areApart(line, edge) ? [] : cut(line, edge, true);
export const beyond = (line: Line, edge: Line) => !edge.length || areApart(line, edge) ? [line] : cut(line, edge, false);

export const solid = (edge: Line, ...details: Line[]): Piece => ({ cover: edge, lines: [edge, ...details.flatMap(line => within(line, edge))] });
export const joined = (cover: Line, ...lines: Line[]): Piece => ({ cover, lines });
export const marks = (...lines: Line[]): Piece => ({ cover: [], lines });
export const stacked = (pieces: Piece[]) => pieces.reduce<Line[]>((lines, { cover, lines: added }) => [...lines.flatMap(line => beyond(line, cover)), ...added], []);
export const moved = (pieces: Piece[], placing: Placing) => pieces.map(({ cover, lines }): Piece => ({ cover: placed(cover, placing), lines: lines.map(line => placed(line, placing)) }));

const halves = (half: number | ((share: number) => number)) => typeof half === 'number' ? () => half : half;

export function ribbon(spine: Line, half: number | ((share: number) => number), stripes: readonly number[] = []): Piece {
  const line = resampled(spine), halfAt = halves(half);
  const sides = line.map(([x, y], index): [Pair, Pair] => {
    const [ax, ay] = line[Math.max(0, index - 1)], [bx, by] = line[Math.min(line.length - 1, index + 1)], far = Math.hypot(bx - ax, by - ay);
    const reach = halfAt(index / (line.length - 1)), out: Pair = [-(by - ay) / far * reach, (bx - ax) / far * reach];
    return [[x + out[0], y + out[1]], [x - out[0], y - out[1]]];
  });
  const edge = closed(...sides.map(([left]) => left), ...sides.map(([, right]) => right).reverse());
  return joined(edge, edge, ...stripes.map(share => [...sides[Math.round(share * (sides.length - 1))]]));
}
const bluntAt = (share: number, blunt: number) => Math.sqrt(1 - Math.max(0, 1 - Math.min(share, 1 - share) / blunt) ** 2);
export const strap = (spine: Line, half: number, stripes: readonly number[] = []) => {
  const blunt = Math.min(0.5, half / lengthOf(spine));
  return ribbon(spine, share => half * bluntAt(share, blunt), stripes);
};
export const blade = (spine: Line, half: number) => ribbon(spine, share => half * Math.sin(Math.PI * (0.12 + 0.88 * share)) ** 0.8);
export const leaf = (spine: Line, half: number) => ribbon(spine, share => half * Math.sin(Math.PI * share) ** 0.7);

function bulged([ax, ay]: Pair, [bx, by]: Pair, bulge: number): Line {
  const steps = 12, open = 4 * Math.atan(bulge * 2), chord = Math.hypot(bx - ax, by - ay), radius = chord / 2 / Math.sin(open / 2);
  const facing = Math.atan2(by - ay, bx - ax) + open / 2;
  const middle: Pair = [ax + Math.sin(facing) * radius, ay - Math.cos(facing) * radius];
  return Array.from({ length: steps + 1 }, (_, step): Pair => {
    if (step === 0) return [ax, ay];
    if (step === steps) return [bx, by];
    const turn = facing + Math.PI / 2 - open * step / steps;
    return [middle[0] + Math.cos(turn) * radius, middle[1] + Math.sin(turn) * radius];
  });
}
export const puffs = (bulge: number, ...points: Pair[]): Line => points.slice(1).flatMap((point, index) => bulged(points[index], point, bulge).slice(index ? 1 : 0));

export const finished = (lines: Line[]) => lines.map(line => resampled(line));
