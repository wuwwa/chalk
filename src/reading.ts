import type { Chalk } from './chalk/chalk';
import type { Pair } from './chalk/layout';
import type { Stroke, Touch } from './chalk/strokes';

const settling = 0.7, shortestPause = 0.1, usualPause = 0.45, landing = 0.07, lifting = 0.03, longest = 40, fastest = 4, hurried = 8;
const between = (from: Touch, to: Touch, share: number): Pair => [
  from.place[0] + (to.place[0] - from.place[0]) * share, from.place[1] + (to.place[1] - from.place[1]) * share,
];

export class Reading {
  isOver = false;
  private index = -1;
  private wait = settling;
  private clock = 0;
  private next = 1;
  private phase: 'pausing' | 'landing' | 'writing' | 'lifting' = 'pausing';
  private readonly tempo: number;
  private isHurried = false;

  constructor(private readonly chalk: Chalk, readonly strokes: readonly Stroke[], private readonly onOver: () => void) {
    const total = strokes.reduce((sum, stroke) => sum + this.pauseOf(stroke) + stroke.touches.reduce((time, touch) => time + touch.after, 0), 0);
    this.tempo = Math.min(fastest, Math.max(1, total / longest));
    chalk.interrupted = () => { this.isHurried = true; };
    chalk.view.show(...boundsOf(strokes), 12);
  }

  update(dt: number) {
    if (this.isOver) return;
    const pace = this.tempo * (this.isHurried ? hurried : 1), { chalk } = this;
    chalk.tempo = pace;
    if (this.phase === 'writing') return this.write(dt * pace);
    this.wait -= this.phase === 'pausing' ? dt * pace : dt;
    if (this.wait > 0) return;
    if (this.phase === 'landing') { this.phase = 'writing'; this.clock = 0; this.next = 1; return; }
    if (this.phase === 'lifting') return this.rest();
    this.start();
  }

  private pauseOf({ pause }: Stroke) { return Math.min(usualPause, Math.max(shortestPause, pause)); }

  private rest() {
    const stroke = this.strokes[this.index + 1];
    if (!stroke) return this.finish();
    this.phase = 'pausing';
    this.wait = this.pauseOf(stroke);
    if (this.chalk.view.turnTo(stroke.touches[0].place)) this.wait = settling;
  }

  private start() {
    this.index++;
    const stroke = this.strokes[this.index];
    if (!stroke) return this.finish();
    const [{ place, press }] = stroke.touches;
    this.chalk.guide(stroke.tool, place, press);
    this.phase = 'landing'; this.wait = landing;
  }

  private write(dt: number) {
    const { touches } = this.strokes[this.index], places: Pair[] = [];
    this.clock += dt;
    while (this.next < touches.length && this.clock >= touches[this.next].after) {
      this.clock -= touches[this.next].after;
      places.push(touches[this.next].place);
      this.next++;
    }
    const from = touches[this.next - 1], to = touches[this.next];
    if (!to) {
      this.chalk.guided(places, from.press, false);
      this.chalk.guideEnds();
      this.phase = 'lifting'; this.wait = lifting;
      return;
    }
    const share = to.after > 0 ? this.clock / to.after : 1, isStill = from.place[0] === to.place[0] && from.place[1] === to.place[1];
    if (!isStill) places.push(between(from, to, share));
    this.chalk.guided(places, from.press + (to.press - from.press) * share, isStill && to.press > from.press);
  }

  private finish() {
    this.isOver = true;
    this.chalk.interrupted = null; this.chalk.tempo = 1;
    this.chalk.view.show(...boundsOf(this.strokes), Infinity);
    this.onOver();
  }
}

export function boundsOf(strokes: readonly Stroke[]): [low: Pair, high: Pair] {
  const low: Pair = [Infinity, Infinity], high: Pair = [-Infinity, -Infinity];
  for (const { touches } of strokes) for (const { place } of touches) for (const axis of [0, 1]) {
    low[axis] = Math.min(low[axis], place[axis]); high[axis] = Math.max(high[axis], place[axis]);
  }
  return [low, high];
}
