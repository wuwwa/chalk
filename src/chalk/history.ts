import type { Trace } from './trace';

export const poolSlots = 64;
const mostSteps = 24;
interface Step { tiles: Map<number, number>; trace: Trace; strokes: number; isWhole: boolean }
interface Shelf { store(tile: number, slot: number): void; restore(tile: number, slot: number): void }

export class History {
  private steps: Step[] = [];
  private open: Step | null = null;
  private free = Array.from({ length: poolSlots }, (_, slot) => slot);

  constructor(private readonly shelf: Shelf) {}

  begin(trace: Trace) {
    this.open = { tiles: new Map(), trace, strokes: 0, isWhole: true };
    this.steps.push(this.open);
    if (this.steps.length > mostSteps) this.dropOldest();
  }

  before(tile: number) {
    const { open } = this;
    if (!open?.isWhole || open.tiles.has(tile)) return;
    while (!this.free.length && this.steps[0] !== open) this.dropOldest();
    const slot = this.free.pop();
    if (slot === undefined) { open.isWhole = false; this.release(open); return; }
    this.shelf.store(tile, slot);
    open.tiles.set(tile, slot);
  }

  end(strokes: number) { if (this.open) this.open.strokes = strokes; this.open = null; }

  revertOpen() { return this.open ? this.revert() : null; }
  revertTo(strokes: number) { return this.steps.at(-1)?.strokes === strokes ? this.revert() : null; }

  clear() { this.steps.forEach(step => this.release(step)); this.steps = []; this.open = null; }

  private revert(): Trace | null {
    const step = this.steps.pop();
    this.open = null;
    if (!step) return null;
    if (step.isWhole) step.tiles.forEach((slot, tile) => this.shelf.restore(tile, slot));
    this.release(step);
    return step.isWhole ? step.trace : null;
  }

  private dropOldest() { const step = this.steps.shift(); if (step) this.release(step); }
  private release(step: Step) { this.free.push(...step.tiles.values()); step.tiles.clear(); }
}
