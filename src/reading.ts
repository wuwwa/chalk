import { eraserTool, type Chalk } from './chalk/chalk';
import { clamp, gap, layout, nearestTurn, type Pair } from './chalk/layout';
import type { ChalkView } from './chalk/view';
import type { Stroke, Touch } from './chalk/strokes';

const settling = 0.7, shortestPause = 0.1, usualPause = 0.45, landing = 0.07, lifting = 0.03, handling = 0.13, longest = 40, fastest = 4, mostSteps = 6, hurried = 8, instant = 40, instantRub = 5;
const between = (from: Touch, to: Touch, share: number): Pair => [
  from.place[0] + (to.place[0] - from.place[0]) * share, from.place[1] + (to.place[1] - from.place[1]) * share,
];

const penStep = 0.12;
function pointsAlong(from: Pair, to: Pair): Pair[] {
  const pieces = Math.max(1, Math.ceil(gap(from, to) / penStep));
  return Array.from({ length: pieces }, (_, piece): Pair => [from[0] + (to[0] - from[0]) * (piece + 1) / pieces, from[1] + (to[1] - from[1]) * (piece + 1) / pieces]);
}

export class Reading {
  isOver = false;
  private index = -1;
  private wait = settling;
  private clock = 0;
  private next = 1;
  private pen: Pair = [0, 0];
  private phase: 'pausing' | 'landing' | 'writing' | 'lifting' = 'pausing';
  private readonly tempo: number;
  private readonly pacedSteps: number;
  private isHurried = false;
  isInstant = false;

  constructor(private readonly chalk: Chalk, readonly strokes: readonly Stroke[], readonly movesView: boolean, private readonly onOver: () => void) {
    const total = strokes.reduce((sum, stroke) => sum + handling + this.pauseOf(stroke) + stroke.touches.reduce((time, touch) => time + touch.after, 0), 0);
    const haste = Math.max(1, total / longest);
    this.pacedSteps = Math.min(mostSteps, Math.ceil(haste / 2));
    this.tempo = Math.min(fastest, haste / this.pacedSteps);
    chalk.interrupted = () => { this.isHurried = true; };
    chalk.isViewHeld = !movesView;
    if (movesView) chalk.view.show(...boundsOf(opening(strokes)), 12); else this.wait = 0;
  }

  get steps() { return this.isHurried ? hurried : this.pacedSteps; }

  update(dt: number) {
    if (this.isOver) return;
    const pace = this.isInstant ? instant : this.isHurried ? fastest : this.tempo, { chalk } = this;
    chalk.tempo = pace;
    if (this.phase === 'writing') return this.write(dt * (this.isInstant && this.strokes[this.index].tool === eraserTool ? instantRub : pace));
    this.wait -= this.phase === 'pausing' ? dt * pace : dt;
    if (this.wait > 0) return;
    if (this.phase === 'landing') { this.phase = 'writing'; this.clock = 0; this.next = 1; return; }
    if (this.phase === 'lifting') return this.rest();
    if (this.movesView && this.chalk.view.isTurning) return;
    this.start();
  }

  private pauseOf({ pause }: Stroke) { return Math.min(usualPause, Math.max(shortestPause, pause)); }

  private rest() {
    const stroke = this.strokes[this.index + 1];
    if (!stroke) return this.finish();
    this.phase = 'pausing';
    this.wait = this.pauseOf(stroke);
    if (this.movesView) this.chalk.view.reveal(...boundsOf([stroke]));
  }

  private start() {
    this.index++;
    const stroke = this.strokes[this.index];
    if (!stroke) return this.finish();
    const [{ place, press }] = stroke.touches, [low, high] = boundsOf([stroke]);
    if (this.isInstant) this.chalk.unseenRoll = (low[1] + high[1] - layout.ledgeTop - layout.boardTop) / 2;
    this.pen = place;
    this.chalk.guide(stroke.tool, place, press);
    this.phase = 'landing'; this.wait = landing;
  }

  private write(dt: number) {
    const { touches, tool } = this.strokes[this.index], places: Pair[] = [];
    const passes = (place: Pair) => { places.push(...tool === eraserTool ? [place] : pointsAlong(this.pen, place)); this.pen = place; };
    this.clock += dt;
    while (this.next < touches.length && this.clock >= touches[this.next].after) {
      this.clock -= touches[this.next].after;
      passes(touches[this.next].place);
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
    if (!isStill) passes(between(from, to, share));
    this.chalk.guided(places, from.press + (to.press - from.press) * share, isStill && to.press > from.press);
  }

  private finish() {
    this.isOver = true;
    this.chalk.interrupted = null; this.chalk.tempo = 1; this.chalk.isViewHeld = false; this.chalk.unseenRoll = null;
    if (this.movesView) this.chalk.view.show(...boundsOf(opening([...this.strokes].reverse())), Infinity);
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

const windowful = 6.4, pictureful = 7, leastPictured = 4.5;
export function windowsOver(strokes: readonly Stroke[]): [low: Pair, high: Pair][] {
  const [[left, lowest], [right, top]] = boundsOf(strokes), bottom = Math.max(lowest, top - layout.loop), windows: [Pair, Pair][] = [];
  let high = top;
  while (high - bottom > pictureful) {
    const low = betweenLines(strokes, high - pictureful, high - leastPictured);
    windows.push([[left, low], [right, high]]);
    high = low;
  }
  return [...windows, [[left, bottom], [right, high]]];
}
function betweenLines(strokes: readonly Stroke[], from: number, to: number) {
  const spans = strokes.map(stroke => boundsOf([stroke])).map(([low, high]) => [low[1], high[1]]);
  const crossed = (level: number) => spans.filter(([low, high]) => low < level && high > level).length;
  const levels = Array.from({ length: 26 }, (_, index) => from + (to - from) * index / 25);
  return levels.reduce((best, level) => crossed(level) < crossed(best) ? level : best);
}
export function opening(strokes: readonly Stroke[]): readonly Stroke[] {
  let low = Infinity, high = -Infinity;
  const over = strokes.findIndex(stroke => {
    const [[, bottom], [, top]] = boundsOf([stroke]);
    low = Math.min(low, bottom); high = Math.max(high, top);
    return high - low > windowful;
  });
  return over < 0 ? strokes : strokes.slice(0, Math.max(1, over));
}

const sweepPace = 40, longestSweep = 3.2, rowGap = 0.62, rowReach = 0.5, swingSteps = 16, hiddenBand = 6;

function swing([fromX, fromY]: Pair, [toX, toY]: Pair, bow: number, pace: number): Touch[] {
  const far = Math.hypot(toX - fromX, toY - fromY);
  return Array.from({ length: swingSteps }, (_, step) => {
    const share = (step + 1) / swingSteps, haste = 0.45 + 0.85 * Math.sin((step + 0.5) / swingSteps * Math.PI);
    return { place: [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share + bow * Math.sin(share * Math.PI)], press: 0.5, after: far / swingSteps / pace / haste };
  });
}

function sweepOf([left, bottom]: Pair, [right, top]: Pair): Stroke {
  const rows = Math.max(1, Math.ceil((top - bottom) / rowGap)) + 1, gap = (top - bottom) / Math.max(1, rows - 1), bowed = clamp((right - left) / 8, 1, 2), pace = Math.max(sweepPace, (right - left) * rows / longestSweep);
  const within = ([x, y]: Pair): Pair => [clamp(x, left, right), clamp(y, bottom, top)];
  const touches: Touch[] = [];
  let at: Pair = [left, top];
  for (let row = 0; row < rows; row++) {
    const level = top - row * gap, sag = 0.12 + 0.1 * Math.sin(row * 2.4 + left), end: Pair = [row % 2 ? left : right, level - sag];
    touches.push(...swing(at, end, 0.2 * bowed + 0.1 * Math.sin(row * 1.7), pace));
    at = [end[0], level - gap];
    touches.push({ place: at, press: 0.5, after: (gap - sag) / pace });
  }
  return { tool: eraserTool, pause: 0, touches: [{ place: [left, top], press: 0.5, after: 0 }, ...touches.map(touch => ({ ...touch, place: within(touch.place) }))] };
}

export function sweepsOver(view: ChalkView, strokes: readonly Stroke[]): { seen: Stroke; hidden: Stroke[]; fringe: Stroke[] } {
  const floor = view.roll + layout.ledgeTop + rowReach, ceiling = view.roll + Math.min(layout.boardTop - layout.roller, view.spot([0, 1])[1]) - 0.2, edge = layout.boardWidth / 2 - rowReach;
  const [low, high] = strokes.length ? boundsOf(strokes) : [[0, floor], [0, ceiling]] as [Pair, Pair], shift = nearestTurn(low[1], floor) - low[1];
  const left = clamp(Math.min(view.spot([-view.aspect, 0])[0], low[0] - rowReach), -edge, edge), right = clamp(Math.max(view.spot([view.aspect, 0])[0], high[0] + rowReach), -edge, edge);
  const bands = (from: number, to: number) => to - from < 0.1 ? [] : Array.from({ length: Math.ceil((to - from) / hiddenBand) }, (_, band) => {
    const base = from + band * hiddenBand;
    return sweepOf([clamp(low[0] - rowReach, -edge, edge), base - 0.2], [clamp(high[0] + rowReach, -edge, edge), Math.min(to, base + hiddenBand) + 0.2]);
  });
  const lowest = low[1] + shift - rowReach, highest = Math.min(high[1] + shift + rowReach, lowest + layout.loop);
  const fringe = [sweepOf([left, ceiling + 0.15], [right, ceiling + 0.75]), sweepOf([left, floor - 0.75], [right, floor - 0.15])];
  return { seen: sweepOf([left, floor], [right, ceiling]), fringe, hidden: [...bands(lowest, Math.min(floor, highest)), ...bands(Math.max(ceiling, lowest), highest)] };
}
