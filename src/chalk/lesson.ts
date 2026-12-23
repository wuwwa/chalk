import { glyphs } from './glyphs';
import { Chance, clamp, gap, layout, type Pair } from './layout';

export interface Sweep { path: Pair[]; facing: number; halves: Pair; bite: number }

type Trace = 'fresh' | 'pale' | 'ghost';
interface Mark { width?: number; press?: number; trace?: Trace; yellow?: boolean; wobble?: number; isSmooth?: boolean }
interface Script { size: number; press?: number; trace?: Trace; yellow?: boolean; climb?: number; slant?: number; care?: number; width?: number }

const detail = 110;
const plus = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
const same = (a: Pair, b: Pair) => a[0] === b[0] && a[1] === b[1];

export function resampled(points: readonly Pair[]): Pair[] {
  const line = points.slice(1).flatMap((b, index) => {
    const a = points[index], pieces = Math.max(1, Math.floor(gap(a, b) / 0.035));
    return Array.from({ length: pieces }, (_, piece): Pair => [a[0] + (b[0] - a[0]) * piece / pieces, a[1] + (b[1] - a[1]) * piece / pieces]);
  });
  return [...line, points[points.length - 1]];
}

export function rounded(points: readonly Pair[]): Pair[] {
  if (points.length <= 2) return resampled(points);
  const last = points.length - 1;
  const bends = points.slice(0, last).flatMap((a, index) => {
    const b = points[index + 1];
    if (same(a, b)) return [];
    const slope = (from: Pair, to: Pair, share: number): Pair => [(to[0] - from[0]) * share, (to[1] - from[1]) * share];
    const into = index > 0 ? slope(points[index - 1], b, 0.5) : slope(a, b, 1);
    const away = index + 2 < points.length ? slope(a, points[index + 2], 0.5) : slope(a, b, 1);
    return Array.from({ length: 8 }, (_, piece) => {
      const t = piece / 8, t2 = t * t, t3 = t2 * t;
      return a.map((start, axis) => start * (2 * t3 - 3 * t2 + 1) + into[axis] * (t3 - 2 * t2 + t) + b[axis] * (3 * t2 - 2 * t3) + away[axis] * (t3 - t2)) as Pair;
    });
  });
  return [...bends, points[last]];
}

class Hand {
  private readonly random = new Chance(31);
  constructor(private readonly ink: CanvasRenderingContext2D) {}

  stroke(points: readonly Pair[], { width = 0.05, press = 0.8, trace = 'fresh', yellow = false, wobble = 0.006, isSmooth = true }: Mark = {}) {
    const line = resampled(isSmooth ? rounded(points) : points), phase = this.random.range(0, 40), sway = this.random.range(4, 7);
    const drift = (run: number): Pair => [Math.sin(run * sway + phase) * wobble, Math.cos(run * sway * 1.3 + phase) * wobble];
    let run = 0;
    for (let index = 0; index < line.length - 1; index++) {
      const start = plus(line[index], drift(run));
      run += gap(line[index], line[index + 1]);
      const end = plus(line[index + 1], drift(run));
      const weight = press * (1.08 - 0.30 * index / Math.max(1, line.length - 1) + 0.13 * Math.sin(run * 5.1 + phase));
      const level = clamp(weight, 0, 1), blue = yellow ? 255 : 0;
      const [red, green] = trace === 'fresh' ? [level * 0.30, level] : trace === 'pale' ? [level * 0.18, level * 0.95] : [0, level * 0.9];
      this.ink.strokeStyle = `rgb(${red * 255} ${green * 255} ${blue})`;
      this.ink.lineWidth = width * (0.86 + 0.22 * weight + 0.10 * Math.sin(run * 9 + phase));
      this.ink.beginPath(); this.ink.moveTo(...start); this.ink.lineTo(...end); this.ink.stroke();
    }
  }

  write(text: string, at: Pair, { size, press = 0.8, trace, yellow, climb = 0.02, slant = 0.14, care = 1, width }: Script) {
    const { random } = this, shaky = 1 - care;
    let along = 0;
    for (const letter of text) {
      const strokes = glyphs[letter];
      if (!strokes) { along += 0.34 * size; continue; }
      const grow = size * (1 + random.range(-0.06, 0.06) + shaky * random.range(-0.35, 0.35));
      const tilt = slant + random.range(-0.04, 0.04) + shaky * random.range(-0.5, 0.4);
      const rise = along * climb + random.range(-0.03, 0.03) * size + shaky * random.range(-0.3, 0.3) * size;
      let wide = 0;
      for (const points of strokes) {
        const bent = points.map(([px, py]): Pair => {
          wide = Math.max(wide, px);
          const loose = 0.014 + 0.07 * shaky, x = px + random.range(-1, 1) * loose, y = py + random.range(-1, 1) * loose;
          return [at[0] + along + (x + y * tilt) * grow, at[1] + rise + y * grow];
        });
        const cornered = bent.map((point, index) => index > 0 && same(points[index], points[index - 1]) ? bent[index - 1] : point);
        this.stroke(cornered, { width, press: press * random.range(0.86, 1.08), trace, yellow, wobble: 0.004 + 0.02 * shaky });
      }
      along += (wide + 0.20 + random.range(-0.03, 0.05)) * size;
    }
    return at[0] + along;
  }

  ruled(from: Pair, to: Pair, overshoot: number, press = 0.8) {
    const far = gap(from, to), way: Pair = [(to[0] - from[0]) / far * overshoot, (to[1] - from[1]) / far * overshoot];
    this.stroke([[from[0] - way[0], from[1] - way[1]], plus(to, way)], { width: 0.045, press, wobble: 0.003, isSmooth: false });
  }

  arc([x, y]: Pair, radius: number, from: number, to: number, press: number, trace: Trace = 'fresh') {
    const points = Array.from({ length: 61 }, (_, step): Pair => {
      const angle = from + (to - from) * step / 60;
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    });
    this.stroke(points, { width: 0.042, press, trace, wobble: 0.004, isSmooth: false });
  }
}

function writeExercises(hand: Hand) {
  hand.write('1.', [-10.5, 2.75], { size: 0.4, press: 0.75, trace: 'pale' });
  hand.write('p. 46', [-9.8, 2.75], { size: 0.42, press: 0.7, trace: 'pale' });
  hand.write('2.', [-10.5, 1.85], { size: 0.4, press: 0.75, trace: 'pale' });
  hand.write('9 - 14', [-9.8, 1.85], { size: 0.42, press: 0.75, trace: 'pale' });
  hand.write('25 + 17', [-10.4, 0.6], { size: 0.6, press: 0.55, trace: 'ghost' });
  hand.write('80 : 5', [-9.7, -0.7], { size: 0.62, press: 0.6, trace: 'ghost' });
  hand.write('16', [-8.3, -1.9], { size: 0.7, press: 0.5, trace: 'ghost' });
}

function writeSums(hand: Hand) {
  hand.write('348', [-6.45, 3.45], { size: 0.56 });
  hand.write('+ 275', [-7.1, 2.65], { size: 0.56 });
  hand.ruled([-7.0, 2.46], [-5.15, 2.5], 0.06);
  hand.write('623', [-6.45, 1.72], { size: 0.56, press: 0.9 });
  hand.write('7 x 6 = 42', [-4.7, 3.0], { size: 0.5, press: 0.85 });
  hand.write('8 x 6 = 48', [-4.75, 2.1], { size: 0.5, press: 0.85 });
  hand.write('9 x 7 =', [-6.6, 0.0], { size: 0.56, press: 0.7, trace: 'ghost' });
  hand.write('62', [-4.2, 0.0], { size: 0.56, press: 0.95, trace: 'ghost' });
  hand.write('63', [-4.12, 0.05], { size: 0.6, press: 0.8, trace: 'ghost', yellow: true });
  hand.write('144 : 12', [-6.8, -1.35], { size: 0.52, press: 0.85 });
  hand.write('= 12', [-4.3, -1.35], { size: 0.52, press: 0.85 });
  hand.write('56 - 19', [-6.3, -2.45], { size: 0.5, press: 0.7, trace: 'ghost' });
}

function writeOldMiddle(hand: Hand) {
  hand.write('3 + 5 = 8', [-1.75, 2.85], { size: 0.6, press: 0.6, trace: 'ghost' });
  hand.write('+', [0.85, 1.75], { size: 0.95, press: 1, trace: 'pale', width: 0.085 });
  hand.stroke([[1.95, 0.55], [1.72, 0.1], [1.5, -0.25]], { width: 0.1, press: 0.9, trace: 'pale' });
  hand.write('18 :', [-1.6, 0.9], { size: 0.62, press: 0.62, trace: 'ghost' });
  hand.write('x = 4', [-1.7, -2.3], { size: 0.52, press: 0.85, trace: 'pale' });
  hand.write('52', [0.65, -1.9], { size: 0.66, press: 0.55, trace: 'ghost' });
  hand.stroke([[-1.35, -0.9], [-0.6, -0.86], [0.1, -0.9]], { press: 0.5, trace: 'ghost' });
}

function writeGeometry(hand: Hand) {
  const hub: Pair = [3.95, 1.55], corner: Pair = [4.95, -1.95], top: Pair = [4.95, -0.1], side: Pair = [6.65, -1.93];
  hand.arc(hub, 1.12, 0.4, 0.4 + 2 * Math.PI + 0.16, 0.98);
  hand.stroke([hub, plus(hub, [0.006, 0.006])], { width: 0.075, press: 1 });
  hand.ruled(hub, plus(hub, [0.98, 0.54]), 0.02, 0.9);
  hand.write('r', [4.25, 1.98], { size: 0.42 });
  hand.arc([3.3, -1.3], 0.8, 0, 6.4, 0.5, 'ghost');
  hand.ruled(corner, top, 0.13, 0.9);
  hand.ruled(corner, side, 0.15, 0.9);
  hand.ruled(top, side, 0.14, 0.9);
  hand.stroke([[4.95, -1.72], [5.18, -1.72], [5.18, -1.72], [5.18, -1.95]], { width: 0.034, press: 0.75 });
  hand.write('a', [4.62, -1.2], { size: 0.4 });
  hand.write('b', [5.65, -2.4], { size: 0.36 });
  hand.write('c', [5.95, -0.95], { size: 0.4 });
  let pen = 3.1;
  for (const term of ['a', '+', 'b', '=', 'c']) {
    pen = hand.write(term, [pen, 3.55], { size: 0.54, press: 0.95 });
    if (term >= 'a') pen = hand.write('2', [pen - 0.02, 3.86], { size: 0.25, press: 0.95, width: 0.036 }) + 0.10;
  }
  hand.write('C = 2 r', [5.5, 1.5], { size: 0.42, press: 0.6, trace: 'ghost' });
}

function writeShadedEnd(hand: Hand) {
  for (const [row, [name, tally]] of ([['A', 8], ['B', 11], ['C', 4]] as const).entries()) {
    const y = 3.3 - row * 0.92;
    hand.write(name, [7.25, y], { size: 0.46, press: 0.9 });
    for (let mark = 0; mark < tally; mark++) {
      const x = 7.85 + Math.floor(mark / 5) * 0.62 + mark % 5 * 0.105 - (row === 1 ? 0.12 : 0);
      hand.stroke(mark % 5 === 4 ? [[x - 0.46, y + 0.06], [x + 0.03, y + 0.42]] : [[x, y + 0.46], [x - 0.02, y]], { width: 0.042, press: 0.9 });
    }
  }
  const left = 9.4, right = 10.75, low = 2.1, high = 3.35;
  hand.stroke([[left, low], [right, low - 0.03], [right, low - 0.03], [right + 0.03, high], [right + 0.03, high], [left - 0.03, high - 0.02], [left - 0.03, high - 0.02], [left + 0.02, low - 0.07]], { press: 0.9, isSmooth: false });
  hand.write('p. 48', [9.58, 2.82], { size: 0.32, press: 0.9, width: 0.04 });
  hand.write('1 - 12', [9.58, 2.33], { size: 0.32, press: 0.9, width: 0.04 });
  hand.write('7 + 7', [7.7, -0.6], { size: 0.6, press: 0.55, trace: 'ghost' });
  hand.write('30', [9.8, 0.4], { size: 0.7, press: 0.5, trace: 'ghost' });
  hand.write('A a B b C c', [7.5, -2.55], { size: 0.44, press: 0.92, climb: 0.045, slant: 0, care: 0.35, width: 0.056 });
}

function writeFarSide(hand: Hand) {
  const ghost = { trace: 'ghost' } as const;
  hand.write('12 x 4 = 48', [-10.2, -4.9], { size: 0.6, press: 0.7, ...ghost });
  hand.write('7 x 8 = 56', [-9.8, -6.3], { size: 0.62, press: 0.55, ...ghost });
  hand.write('3 : 4', [-6.0, -8.0], { size: 0.6, press: 0.8, trace: 'pale' });
  hand.write('a + b = c', [-5.2, -5.6], { size: 0.56, press: 0.6, ...ghost });
  hand.arc([-0.6, -7.9], 1.35, 0.3, 5.9, 0.6, 'ghost');
  hand.stroke([[-2.4, -7.9], [1.5, -7.86]], { press: 0.5, ...ghost });
  hand.write('A', [-2.2, -6.4], { size: 0.4, press: 0.7, ...ghost });
  hand.write('B', [1.2, -9.1], { size: 0.4, press: 0.7, ...ghost });
  hand.write('2 x + 6 = 14', [2.6, -5.2], { size: 0.52, press: 0.75, ...ghost });
  hand.write('x = 4', [3.4, -6.4], { size: 0.52, press: 0.85, trace: 'pale' });
  hand.stroke([[3.0, -10.6], [3.0, -8.0]], { press: 0.6, ...ghost });
  hand.stroke([[2.8, -10.4], [6.6, -10.4]], { press: 0.6, ...ghost });
  hand.stroke([[3.0, -10.3], [3.9, -9.9], [4.9, -9.1], [6.2, -8.2]], { press: 0.7, ...ghost });
  hand.write('90', [8.0, -5.6], { size: 0.8, press: 0.5, ...ghost });
  hand.write('p. 52', [8.4, -8.4], { size: 0.5, press: 0.7, ...ghost });
  hand.write('16 + 25', [7.6, -10.2], { size: 0.6, press: 0.55, ...ghost });
  hand.write('4 x 4 = 16', [-9.6, -11.2], { size: 0.56, press: 0.5, ...ghost });
  hand.write('c a b', [-1.2, -11.4], { size: 0.6, press: 0.45, ...ghost });
}

export function lessonInk() {
  const canvas = document.createElement('canvas');
  canvas.width = layout.boardWidth * detail; canvas.height = layout.loop * detail;
  const ink = canvas.getContext('2d');
  if (!ink) throw new Error('Chalk needs Canvas 2D.');
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.setTransform(detail, 0, 0, -detail, -layout.boardLeft * detail, layout.boardTop * detail);
  ink.globalCompositeOperation = 'lighten'; ink.lineCap = 'round';
  const hand = new Hand(ink);
  writeExercises(hand); writeSums(hand); writeOldMiddle(hand); writeGeometry(hand); writeShadedEnd(hand); writeFarSide(hand);
  return canvas;
}

const stations: readonly Pair[] = [[-10.6, 1.0], [-8.4, 1.1], [-6.2, 0.85], [-4.0, 1.0], [-1.9, 1.3], [0.2, 1.4], [2.2, 1.2], [4.6, 1.15], [6.9, 0.95], [9.2, 1.0], [11.2, 1.0]];

function arcs([px, py]: Pair, radius: number, from: number, to: number, bite: number): Sweep[] {
  const steps = Math.max(4, Math.floor(radius * Math.abs(to - from) / 0.6)), pieces: Pair[][] = [[]];
  for (let step = 0; step <= steps; step++) {
    const angle = from + (to - from) * step / steps, x = px + Math.sin(angle) * radius, y = py + Math.cos(angle) * radius;
    if (y > layout.boardTop + 0.6 || y < layout.ledgeTop - 0.6 || Math.abs(x) > 11.2) pieces.push([]);
    else pieces[pieces.length - 1].push([x, y]);
  }
  return pieces.filter(path => path.length > 1).map(path => {
    const [first, last] = [path[0], path[path.length - 1]];
    return { path, facing: Math.atan2(last[1] - first[1], last[0] - first[0]) + 1.38, halves: [0.66, 0.21], bite };
  });
}

export function wipedSweeps(): Sweep[] {
  const random = new Chance(41), rows = Math.ceil(layout.loop / 0.56), edge = layout.boardWidth / 2;
  return Array.from({ length: rows }, (_, row) => {
    const level = layout.boardTop - row * layout.loop / rows, side = row % 2 ? 1 : -1, sag = random.range(0.05, 0.2), bow = random.range(0.1, 0.45);
    const path = Array.from({ length: 13 }, (_, step): Pair => [side * edge * (step / 6 - 1), level - sag * step / 12 + bow * Math.sin(step / 12 * Math.PI)]);
    return { path, facing: 1.38, halves: [0.66, 0.21], bite: random.range(2.0, 3.0) };
  });
}

export function lessonSweeps(): Sweep[] {
  const random = new Chance(88);
  return [0, 7.95, 13.2].flatMap(down => stations.flatMap(([x, strength], index) => [0, 1, 2, 3].flatMap(row => {
    const radius = 2.1 + 1.75 * row + random.range(-0.3, 0.3);
    const pivot: Pair = [x + random.range(-0.4, 0.4), -4.1 + random.range(-0.3, 0.3)];
    const open = 0.62 + random.range(-0.16, 0.12), lean = random.range(-0.18, 0.18), side = (index + row) % 2 ? 1 : -1;
    return arcs(pivot, radius, side * open + lean, -side * open + lean, strength * random.range(0.6, 1.3) * 1.5).map(sweep => ({ ...sweep, path: sweep.path.map(([px, py]): Pair => [px, py - down]) }));
  })));
}
