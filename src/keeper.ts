import type { ChalkBoard } from './chalk/board';
import type { ChalkView } from './chalk/view';
import type { Stroke, StrokeLog } from './chalk/strokes';
import { pack, squeeze, unpack, unsqueeze } from './letter';
import { change, readAll } from './storage';

const quietFor = 0.7;
interface Pixels { tiles: [tile: number, bytes: Uint8Array][]; trace: Uint8Array }
export interface Kept { strokes: Stroke[]; note: string | null; roll: number; pixels: Pixels | null }

export class Keeper {
  note: string | null = null;
  private saving: Promise<void> = Promise.resolve();
  private sinceTouched = 0;
  private isSaving = false;
  private startsOver = false;

  constructor(private readonly board: ChalkBoard, private readonly log: StrokeLog, private readonly view: ChalkView) {}

  async load(): Promise<Kept | null> {
    try {
      const found = await readAll('board');
      if (!found.has('strokes')) return null;
      const strokes = unpack(found.get('strokes')), note = found.get('note') ?? null, roll = Number(found.get('roll')) || 0;
      if (found.get('shape') !== this.board.shape) return { strokes, note, roll, pixels: null };
      const tiles = await Promise.all([...found].filter(([key]) => typeof key === 'number').map(async ([key, bytes]): Promise<[number, Uint8Array]> => [key as number, await unsqueeze(bytes, Infinity, 'gzip')]));
      return { strokes, note, roll, pixels: { tiles, trace: found.get('trace') } };
    } catch { return null; }
  }

  putBack({ tiles, trace }: Pixels) {
    for (const [tile, bytes] of tiles) this.board.writeTile(tile, bytes);
    this.board.trace.unpack(trace);
    this.board.touched.clear();
  }

  startOver() { this.board.touched.clear(); this.startsOver = true; this.sinceTouched = 0; }

  update(dt: number, isBusy: boolean) {
    this.sinceTouched = isBusy ? 0 : this.sinceTouched + dt;
    if (this.sinceTouched > quietFor && !this.isSaving && (this.startsOver || this.board.touched.size)) void this.save();
  }

  save(): Promise<void> {
    return this.saving = this.saving.then(() => this.write()).catch(() => {});
  }

  private async write() {
    const { board, log, note, startsOver } = this, touched = [...board.touched];
    if (!touched.length && !startsOver) return;
    this.isSaving = true;
    board.touched.clear(); this.startsOver = false;
    try {
      const trace = board.trace.pack(), strokes = pack(log.strokes);
      const tiles = await Promise.all(touched.map(async tile => [tile, await squeeze(await board.readTile(tile), 'gzip')] as const));
      await change('board', store => {
        if (startsOver) store.clear();
        for (const [tile, bytes] of tiles) store.put(bytes, tile);
        store.put(board.shape, 'shape'); store.put(trace, 'trace'); store.put(strokes, 'strokes'); store.put(note, 'note'); store.put(this.view.roll, 'roll');
      });
    } catch (error) {
      touched.forEach(tile => board.touched.add(tile));
      this.startsOver ||= startsOver; this.sinceTouched = -10;
      throw error;
    } finally { this.isSaving = false; }
  }
}
