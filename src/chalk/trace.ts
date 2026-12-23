import { clamp, gap, layout, wrapped, type Pair } from './layout';

export interface Dab { start: Pair; end: Pair; press: number; run: number; width: number; crush: number }
export interface Ground { coat: number; film: number }

const cell = 0.08, behindTip = 0.28;
const columns = Math.ceil(layout.boardWidth / cell), rows = Math.round(layout.loop / cell);
const left = layout.boardLeft, bottom = layout.boardTop - layout.loop;
const bare: Ground = { coat: 0, film: 0 };

export function fromLeg([x, y]: Pair, start: Pair, end: Pair): Pair {
  const wide = end[0] - start[0], tall = end[1] - start[1], size = wide * wide + tall * tall;
  const share = size > 0 ? clamp(((x - start[0]) * wide + (y - start[1]) * tall) / size, 0, 1) : 0;
  return [x - start[0] - wide * share, y - start[1] - tall * share];
}

export class Trace {
  private coat = new Float32Array(columns * rows);
  private film = new Float32Array(columns * rows);
  private fresh: Dab[] = [];

  copy() {
    const copy = new Trace();
    copy.coat = this.coat.slice(); copy.film = this.film.slice(); copy.fresh = [...this.fresh];
    return copy;
  }

  pack(): Uint8Array<ArrayBuffer> {
    this.lifted();
    const { coat, film } = this, bytes = new Uint8Array(coat.length + film.length);
    for (let index = 0; index < coat.length; index++) { bytes[index] = Math.round(clamp(coat[index], 0, 1) * 255); bytes[coat.length + index] = Math.round(clamp(film[index], 0, 1) * 255); }
    return bytes;
  }
  unpack(bytes: Uint8Array) {
    if (bytes.length !== this.coat.length * 2) return;
    this.coat.forEach((_, index) => { this.coat[index] = bytes[index] / 255; this.film[index] = bytes[this.coat.length + index] / 255; });
  }

  ground([x, y]: Pair): Ground {
    const column = Math.floor((x - left) / cell), row = wrapped(Math.floor((y - bottom) / cell), rows);
    if (column < 0 || column >= columns) return bare;
    const index = row * columns + column;
    return { coat: this.coat[index], film: this.film[index] };
  }

  laid(dabs: readonly Dab[]) {
    if (!dabs.length) return;
    const tip = dabs[dabs.length - 1].end;
    this.fresh.push(...dabs);
    const near = this.fresh.findIndex(dab => gap(dab.end, tip) < behindTip);
    this.fresh.splice(0, near < 0 ? this.fresh.length : near).forEach(dab => this.settle(dab));
  }

  lifted() { this.fresh.splice(0).forEach(dab => this.settle(dab)); }

  wiped(start: Pair, end: Pair, facing: number, halves: Pair) {
    const c = Math.cos(facing), s = Math.sin(facing);
    this.visit(start, end, Math.hypot(...halves), (place, index) => {
      const [x, y] = fromLeg(place, start, end);
      if (Math.abs(x * c + y * s) >= halves[0] || Math.abs(y * c - x * s) >= halves[1]) return;
      this.film[index] += (0.45 + 0.55 * this.coat[index] - this.film[index]) * 0.35;
      this.coat[index] *= 0.72;
    });
  }

  private settle({ start, end, press, width }: Dab) {
    const reach = Math.max(width, cell * 0.6), laid = Math.min(0.6, 0.45 * press * Math.min(1, 0.15 + gap(start, end) / cell));
    this.visit(start, end, reach, (place, index) => {
      if (Math.hypot(...fromLeg(place, start, end)) < reach) this.coat[index] += (1 - this.coat[index]) * laid;
    });
  }

  private visit(start: Pair, end: Pair, reach: number, change: (place: Pair, index: number) => void) {
    const spot = (value: number, origin: number) => Math.floor((value - origin) / cell);
    const first = Math.max(0, spot(Math.min(start[0], end[0]) - reach, left)), last = Math.min(columns - 1, spot(Math.max(start[0], end[0]) + reach, left));
    const low = spot(Math.min(start[1], end[1]) - reach, bottom), high = spot(Math.max(start[1], end[1]) + reach, bottom);
    for (let row = low; row <= high; row++) for (let column = first; column <= last; column++) {
      change([left + (column + 0.5) * cell, bottom + (row + 0.5) * cell], wrapped(row, rows) * columns + column);
    }
  }
}
