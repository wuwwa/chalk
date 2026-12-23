import { eraserTool, type Chalk } from './chalk/chalk';
import { clamp, layout, nearestTurn, type Pair } from './chalk/layout';
import type { ChalkView } from './chalk/view';
import type { Stroke, Touch } from './chalk/strokes';

const settling = 0.7, shortestPause = 0.1, usualPause = 0.45, landing = 0.07, lifting = 0.03, longest = 40, fastest = 4, hurried = 8, instant = 40;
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
  isInstant = false;

  constructor(private readonly chalk: Chalk, readonly strokes: readonly Stroke[], readonly movesView: boolean, private readonly onOver: () => void) {
    const total = strokes.reduce((sum, stroke) => sum + this.pauseOf(stroke) + stroke.touches.reduce((time, touch) => time + touch.after, 0), 0);
    this.tempo = Math.min(fastest, Math.max(1, total / longest));
    chalk.interrupted = () => { this.isHurried = true; };
    chalk.isViewHeld = !movesView;
    if (movesView) chalk.view.show(...boundsOf(strokes), 12); else this.wait = 0;
  }

  update(dt: number) {
    if (this.isOver) return;
    const pace = this.isInstant ? instant : this.tempo * (this.isHurried ? hurried : 1), { chalk } = this;
    chalk.tempo = pace;
    if (this.phase === 'writing') return this.write(dt * pace);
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
    this.chalk.interrupted = null; this.chalk.tempo = 1; this.chalk.isViewHeld = false; this.chalk.unseenRoll = null;
    if (this.movesView) this.chalk.view.show(...boundsOf(this.strokes), Infinity);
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

const sweepPace = 40, longestSweep = 3.2, rowGap = 0.62, rowReach = 0.5, swingSteps = 16, hiddenBand = 6;

function swing([fromX, fromY]: Pair, [toX, toY]: Pair, bow: number, pace: number): Touch[] {
  const far = Math.hypot(toX - fromX, toY - fromY);
  return Array.from({ length: swingSteps }, (_, step) => {
    const share = (step + 1) / swingSteps, haste = 0.45 + 0.85 * Math.sin((step + 0.5) / swingSteps * Math.PI);
    return { place: [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share + bow * Math.sin(share * Math.PI)], press: 0.5, after: far / swingSteps / pace / haste };
  });
}

export function sweepOf([left, bottom]: Pair, [right, top]: Pair): Stroke {
  const rows = Math.max(1, Math.ceil((top - bottom) / rowGap)), pace = Math.max(sweepPace, (right - left) * rows / longestSweep);
  const uneven = (row: number) => 0.16 * Math.sin(row * 2.4 + left);
  const within = ([x, y]: Pair): Pair => [clamp(x, left, right), clamp(y, bottom, top)];
  const turns = Array.from({ length: rows + 2 }, (_, row) => within([row % 2 ? right - Math.abs(uneven(row)) : left + Math.abs(uneven(row)), top + (bottom - top) * Math.min(1, row / rows) + uneven(row)]));
  const touches = turns.slice(1).flatMap((turn, row) => swing(turns[row], turn, 0.42 + uneven(row * 3), pace).map(touch => ({ ...touch, place: within(touch.place) })));
  return { tool: eraserTool, pause: 0, touches: [{ place: turns[0], press: 0.5, after: 0 }, ...touches] };
}

export function sweepsOver(view: ChalkView, strokes: readonly Stroke[]): { seen: Stroke; hidden: Stroke[] } {
  const floor = view.roll + layout.ledgeTop + rowReach, ceiling = view.roll + Math.min(layout.boardTop - layout.roller, view.spot([0, 1])[1]) - 0.2, edge = layout.boardWidth / 2 - rowReach;
  const [low, high] = strokes.length ? boundsOf(strokes) : [[0, floor], [0, ceiling]] as [Pair, Pair], shift = nearestTurn(low[1], floor) - low[1];
  const left = clamp(Math.min(view.spot([-view.aspect, 0])[0], low[0] - rowReach), -edge, edge), right = clamp(Math.max(view.spot([view.aspect, 0])[0], high[0] + rowReach), -edge, edge);
  const bands = (from: number, to: number) => to - from < 0.1 ? [] : Array.from({ length: Math.ceil((to - from) / hiddenBand) }, (_, band) => {
    const base = from + band * hiddenBand;
    return sweepOf([clamp(low[0] - rowReach, -edge, edge), base - 0.2], [clamp(high[0] + rowReach, -edge, edge), Math.min(to, base + hiddenBand) + 0.2]);
  });
  const lowest = low[1] + shift - rowReach, highest = Math.min(high[1] + shift + rowReach, lowest + layout.loop);
  return { seen: sweepOf([left, floor], [right, ceiling]), hidden: [...bands(lowest, Math.min(floor, highest)), ...bands(Math.max(ceiling, lowest), highest)] };
}
