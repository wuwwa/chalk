import { nearestTurn, type Pair } from './layout';

export interface Touch { place: Pair; press: number; after: number }
export interface Stroke { tool: number; pause: number; touches: Touch[] }

const looseness = 0.012, pressWeight = 0.08;

export class StrokeLog {
  strokes: Stroke[] = [];
  revision = 0;
  private open: Stroke | null = null;
  private idle = 0;
  private shift = 0;

  wait(dt: number) { if (!this.open) this.idle += dt; }
  begin(tool: number, place: Pair, press: number) {
    this.end();
    const last = this.strokes.at(-1)?.touches.at(-1)?.place[1] ?? 0;
    this.shift = nearestTurn(place[1], last) - place[1];
    this.open = { tool, pause: this.idle, touches: [{ place: this.shifted(place), press, after: 0 }] };
    this.idle = 0;
  }
  move(places: readonly Pair[], press: number, dt: number) {
    const { open } = this;
    if (!open) return;
    if (!places.length) open.touches.push({ place: open.touches[open.touches.length - 1].place, press, after: dt });
    for (const place of places) open.touches.push({ place: this.shifted(place), press, after: dt / places.length });
  }
  end() {
    if (this.open) { this.strokes.push({ ...this.open, touches: thinned(this.open.touches, looseness) }); this.revision++; }
    this.open = null;
  }
  private shifted([x, y]: Pair): Pair { return [x, y + this.shift]; }
  drop() { this.open = null; }
  fill(strokes: readonly Stroke[]) { this.strokes = [...strokes]; this.revision++; }
  clear() { this.strokes = []; this.revision++; this.open = null; this.idle = 0; }
}

export function thinned(touches: readonly Touch[], tolerance: number): Touch[] {
  const keeps = new Set([0, touches.length - 1]), spans: Pair[] = [[0, touches.length - 1]];
  while (spans.length) {
    const [first, last] = spans.pop()!;
    let worst = tolerance, split = -1;
    for (let index = first + 1; index < last; index++) {
      const away = strayed(touches[index], touches[first], touches[last]);
      if (away > worst) { worst = away; split = index; }
    }
    if (split < 0) continue;
    keeps.add(split);
    spans.push([first, split], [split, last]);
  }
  const kept: Touch[] = [];
  let after = 0;
  touches.forEach((touch, index) => {
    after += touch.after;
    if (keeps.has(index)) { kept.push({ ...touch, after }); after = 0; }
  });
  return kept;
}

function strayed({ place: [x, y], press }: Touch, from: Touch, to: Touch) {
  const wide = to.place[0] - from.place[0], tall = to.place[1] - from.place[1], size = wide * wide + tall * tall;
  const share = size > 0 ? Math.min(1, Math.max(0, ((x - from.place[0]) * wide + (y - from.place[1]) * tall) / size)) : 0;
  const pressed = from.press + (to.press - from.press) * share;
  return Math.hypot(x - from.place[0] - wide * share, y - from.place[1] - tall * share) + Math.abs(press - pressed) * pressWeight;
}

export function boundsOf(strokes: readonly Stroke[]): [low: Pair, high: Pair] {
  const low: Pair = [Infinity, Infinity], high: Pair = [-Infinity, -Infinity];
  for (const { touches } of strokes) for (const { place } of touches) for (const axis of [0, 1]) {
    low[axis] = Math.min(low[axis], place[axis]); high[axis] = Math.max(high[axis], place[axis]);
  }
  return [low, high];
}

export function betweenLines(strokes: readonly Stroke[], from: number, to: number) {
  const spans = strokes.map(stroke => boundsOf([stroke])).map(([low, high]) => [low[1], high[1]]);
  const crossed = (level: number) => spans.filter(([low, high]) => low < level && high > level).length;
  const levels = Array.from({ length: 26 }, (_, index) => from + (to - from) * index / 25);
  return levels.reduce((best, level) => crossed(level) < crossed(best) ? level : best);
}
