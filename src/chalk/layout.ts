export type Pair = [number, number];
export type Place = [number, number, number];
export type Four = [number, number, number, number];

export interface ChalkMake { colour: Place; length: number; start: number; radius: number; silk: number; grit: number }

const chalkRadius = 0.088;
const gritty = (colour: Place, length: number, start: number): ChalkMake => ({ colour, length, start, radius: chalkRadius, silk: 0, grit: 1 });

export const dabLimit = 48;
export const smoothWhite: ChalkMake = { colour: [0.97, 0.955, 0.90], length: 0.84, start: -0.925, radius: 0.112, silk: 1, grit: 0 };
const green = gritty([0.36, 0.62, 0.30], 0.56, -0.66);
export const chalks: ChalkMake[] = [
  gritty([0.88, 0.87, 0.83], 0.72, -0.055),
  gritty([0.90, 0.70, 0.22], 0.48, 0.695),
  gritty([0.86, 0.33, 0.30], 0.38, 1.205),
  gritty([0.27, 0.52, 0.78], 0.35, 1.615),
  smoothWhite,
];
export function layOutForColouring() { chalks[chalks.indexOf(smoothWhite)] = green; }

const ledgeTop = -2.95, restDepth = 0.3;
const along = (x: number, y: number, z: number): Place => {
  const size = Math.hypot(x, y, z);
  return [x / size, y / size, z / size];
};

export const layout = {
  distance: 14, cameraHeight: 1.5, viewHeight: 8.74,
  boardLeft: -11, boardTop: 5, boardWidth: 22, loop: 18, roller: 0.45, section: 9,
  ledgeTop, ledgeDepth: 0.6, ledgeHeight: 0.2, frame: 0.3,
  floorHeight: -9, ceilingHeight: 11, wallDepth: -0.12, restDepth,
  chalkRadius, eraserHalf: [0.5, 0.21] as Pair, eraserThickness: 0.38,
  chalkReach: [-0.12, 0.36] as Pair, eraserReach: [0, 0.24] as Pair, ledgeGrip: 0.52,
  heldAxis: along(0.6, -0.56, 0.58), sideAxis: along(0.72, -0.66, 0.10),
  eraserRest: [-1.455, ledgeTop, restDepth] as Place,
};

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const smooth = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
export const toward = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const gap = (a: Pair, b: Pair) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const wrapped = (value: number, size: number) => ((value % size) + size) % size;
export const nearestTurn = (value: number, to: number) => value + Math.round((to - value) / layout.loop) * layout.loop;

export function onBoard([x, y]: Pair, margin: number): Pair {
  const { boardLeft, boardWidth, boardTop } = layout;
  return [clamp(x, boardLeft + margin, boardLeft + boardWidth - margin), clamp(y, ledgeTop + margin, boardTop - layout.roller - margin)];
}

export function shareWithin([fromX, fromY]: Pair, [toX, toY]: Pair, margin: number) {
  const { boardLeft, boardWidth, boardTop } = layout;
  const along = (from: number, to: number, low: number, high: number) => to > high ? (high - from) / (to - from) : to < low ? (low - from) / (to - from) : 1;
  return clamp(Math.min(along(fromX, toX, boardLeft + margin, boardLeft + boardWidth - margin), along(fromY, toY, ledgeTop + margin, boardTop - layout.roller - margin)), 0, 1);
}

export class Chance {
  private state: number;
  constructor(seed: number) { this.state = seed >>> 0 || 1; }
  next() {
    let state = this.state;
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    this.state = state >>> 0;
    return this.state / 4294967296;
  }
  range(low: number, high: number) { return low + (high - low) * this.next(); }
}

export class Lumps {
  constructor(private readonly seed: number) {}
  private hash(x: number, y: number) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(this.seed, 1442695041) | 0;
    h = Math.imul(h ^ h >> 13, 1274126177);
    return ((h ^ h >> 16) >>> 0) / 4294967296;
  }
  private value(x: number, y: number) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const top = this.hash(xi, yi) + (this.hash(xi + 1, yi) - this.hash(xi, yi)) * u;
    const bottom = this.hash(xi, yi + 1) + (this.hash(xi + 1, yi + 1) - this.hash(xi, yi + 1)) * u;
    return top + (bottom - top) * v;
  }
  fbm(x: number, y: number, octaves: number) {
    let amplitude = 0.5, frequency = 1, sum = 0, norm = 0;
    for (let octave = 0; octave < octaves; octave++) {
      sum += amplitude * this.value(x * frequency, y * frequency);
      norm += amplitude; amplitude *= 0.5; frequency *= 2;
    }
    return sum / norm;
  }
}
