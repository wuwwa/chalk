import { gap, layout, smooth, toward, type Pair } from './layout';
import type { ChalkMake } from './makes';
import type { Dab } from './trace';

const longestDab = 0.07, mostDabs = 48, longestScrub = 2.4, retreat = 0.10, skipEvery = 0.33, glide = 52, mostLag = 0.12;
const [heldX, heldY] = layout.heldAxis, heldFlat = Math.hypot(heldX, heldY);
export const awayFromHand: Pair = [-heldX / heldFlat, -heldY / heldFlat];
export const towards = (a: Pair, b: Pair, t: number): Pair => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const lean = (a: Pair, b: Pair) => a[0] * b[0] + a[1] * b[1];
export const straightened = ([x, y]: Pair, otherwise: Pair): Pair => {
  const far = Math.hypot(x, y);
  return far > 1e-3 ? [x / far, y / far] : otherwise;
};

export class ChalkLine {
  tip: Pair;
  side = 0;
  private goal: Pair;
  private control: Pair;
  private laidPress: number;
  private skips = 0;
  private turns = 0;
  private heading: Pair = [0, 0];
  private corner: Pair;
  private farthest: Pair;
  private lastLeg: Pair = [0, 0];
  private lastFar: Pair | null = null;
  private scrubs = 0;
  private straight = 0;
  private skipping = 0;
  private skipRun = 0;

  constructor(place: Pair, private run: number, private press: number, private readonly make: ChalkMake) {
    this.tip = this.goal = this.control = this.corner = this.farthest = place;
    this.laidPress = press;
  }

  private crush(press: number) { return this.make.kind === 'plain' ? smooth(0.55, 1, press) * this.make.grit : 0; }
  private width(press: number, gritty: number) {
    const { kind, mark } = this.make;
    if (kind === 'soft') return mark * (0.94 + 0.12 * press);
    if (kind === 'thin') return mark * (0.86 + 0.34 * press);
    return mark * (kind === 'smooth' ? 0.17 + 1.13 * press * press : gritty);
  }

  shift(by: number) {
    const shifted = ([x, y]: Pair): Pair => [x, y + by];
    this.tip = shifted(this.tip); this.goal = shifted(this.goal); this.control = shifted(this.control);
    this.corner = shifted(this.corner); this.farthest = shifted(this.farthest);
    if (this.lastFar) this.lastFar = shifted(this.lastFar);
  }

  get opening(): Dab {
    const { press, run, tip } = this;
    const width = this.make.tilts ? 0.4 + 1.05 * press : 0.32 + 1.23 * press * press;
    return { start: tip, end: tip, press: 0.7 + 0.6 * press, run, width: this.width(press, width), crush: this.crush(press) };
  }

  get unfinished(): Pair | null { return this.make.silk > 0 && gap(this.goal, this.control) > 0.006 ? this.goal : null; }

  grind(force: number, shift: Pair): Dab {
    this.press = this.laidPress = force;
    this.run += 0.011;
    return { start: this.tip, end: [this.tip[0] + shift[0], this.tip[1] + shift[1]], press: 0.6 + 0.6 * force, run: this.run, width: this.width(force, 0.35 + 1.35 * force), crush: this.crush(force) };
  }

  follow(finger: Pair, pace: number, force: number, dt: number): Dab[] {
    this.goal = finger;
    const isSilky = this.make.silk > 0, place = isSilky ? towards(this.control, finger, this.glideBy(gap(this.control, finger), dt)) : finger;
    if (gap(place, this.control) <= 0.004) return [];
    if (this.make.tilts) this.feelScrub(place);
    this.feelWay(place, pace, dt);
    this.press += (force - this.press) * toward(isSilky ? 22 : 48, dt);
    return this.curve(towards(this.control, place, 0.5), place);
  }

  private glideBy(far: number, dt: number) { return Math.max(toward(glide, dt), this.make.tilts || far <= mostLag ? 0 : 1 - mostLag / far); }

  takeTurns() { const { turns } = this; this.turns = 0; return turns; }
  takeSkips() { const { skips } = this; this.skips = 0; return skips; }

  finish(): Dab[] {
    const { tip, goal, control, make } = this;
    if (tip[0] === goal[0] && tip[1] === goal[1] && tip[0] === control[0] && tip[1] === control[1]) return [];
    this.press *= 0.72 + 0.2 * make.silk;
    const reached = make.silk > 0 ? this.curve(towards(control, goal, 0.5), goal) : [];
    return [...reached, ...this.curve(this.control, this.control)];
  }

  private feelScrub(place: Pair) {
    const reach = gap(place, this.corner);
    if (reach >= gap(this.farthest, this.corner)) this.farthest = place;
    if (reach > longestScrub) { this.scrubs = 0; this.side = Math.max(0, this.side - gap(place, this.control) * 0.9); }
    const leg: Pair = [this.farthest[0] - this.corner[0], this.farthest[1] - this.corner[1]], size = Math.hypot(...leg);
    if (size <= 0.16 || gap(place, this.farthest) <= retreat || reach >= size - retreat * 0.6) return;
    this.turns++;
    const lastSize = Math.hypot(...this.lastLeg), doublesBack = lastSize > 0 && lean(leg, this.lastLeg) / size / lastSize < -0.88;
    const advance = this.lastFar ? gap(this.lastFar, this.farthest) : Infinity;
    const isScrub = doublesBack && advance < 0.25 * size && size < longestScrub;
    this.scrubs = isScrub ? this.scrubs + 1 : 0;
    if (this.scrubs >= 3) this.side = Math.min(1, this.side + 0.3); else if (!isScrub) this.side *= 0.5;
    this.lastFar = this.corner; this.lastLeg = leg; this.corner = this.farthest; this.farthest = place;
  }

  private laidAt(press: number) {
    const { kind } = this.make;
    if (kind === 'soft') return 0.56 + 0.62 * press;
    if (kind === 'thin') return 0.62 + 0.62 * press;
    return (0.44 + 1.06 * press - 0.24 * press * press) * (1 - 0.46 * this.side);
  }

  private feelWay(place: Pair, pace: number, dt: number) {
    const far = gap(place, this.control), way: Pair = [(place[0] - this.control[0]) / far, (place[1] - this.control[1]) / far];
    const bend = lean(way, this.heading), blend = Math.min(1, far * 5);
    this.heading = straightened([this.heading[0] + way[0] * blend, this.heading[1] + way[1] * blend], way);
    this.straight = bend > 0.94 ? this.straight + far : 0;
    const wants = smooth(0.80, 0.93, lean(way, awayFromHand)) * smooth(0.3, 0.6, this.straight) * smooth(9, 14, pace) * (1 - this.side) * (this.make.kind === 'plain' ? 1 : 0);
    this.skipping += ((wants > 0.5 ? 1 : 0) - this.skipping) * toward(30, dt);
  }

  private skipPress(far: number) {
    if (this.skipping <= 0.5) return 1;
    const before = Math.floor(this.skipRun / skipEvery);
    this.skipRun += far;
    if (Math.floor(this.skipRun / skipEvery) > before) this.skips++;
    return 1 - 0.45 * smooth(0.1, 0.5, Math.abs(this.skipRun / skipEvery % 1 - 0.5) * 2);
  }

  private curve(end: Pair, nextControl: Pair): Dab[] {
    const start = this.tip, bend = this.control, begun = this.laidPress, aimed = this.press, { side, make } = this;
    const pieces = Math.min(mostDabs, Math.max(1, Math.ceil((gap(start, bend) + gap(bend, end)) / longestDab))), dabs: Dab[] = [];
    for (let piece = 1; piece <= pieces; piece++) {
      const t = piece / pieces, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
      const next: Pair = [start[0] * a + bend[0] * b + end[0] * c, start[1] * a + bend[1] * b + end[1] * c];
      const press = begun + (aimed - begun) * t, far = gap(this.tip, next), hop = this.skipPress(far);
      const wobble = 1 + (0.07 * Math.sin(this.run * 2.3) + 0.04 * Math.sin(this.run * 7.1 + 1)) * make.grit;
      if (hop > 0) dabs.push({
        start: this.tip, end: next, press: this.laidAt(press) * wobble * hop, run: this.run,
        width: this.width(press, 0.32 + 1.23 * press * press) + make.mark * (2.0 + 1.6 * press) * side, crush: this.crush(press) * (1 - side),
      });
      this.run += far; this.tip = next;
    }
    this.control = nextControl; this.laidPress = aimed;
    return dabs;
  }
}
