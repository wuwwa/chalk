import type { ChalkBoard } from './chalk/board';
import type { ChalkView } from './chalk/view';
import type { Stroke, StrokeLog } from './chalk/strokes';
import { pack, squeeze, unpack, unsqueeze } from './letter';
import { change, readAll } from './storage';

const quietFor = 0.7, tilesAtOnce = 4, unfinished = 'unfinished';
interface Pixels { tiles: [tile: number, bytes: Uint8Array][]; trace: Uint8Array }
export interface Kept { strokes: Stroke[]; note: string | null; roll: number; pixels: Pixels | null }

export class Keeper {
  note: string | null = null;
  beingLaid: readonly Stroke[] | null = null;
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
      if (found.get('shape') !== this.board.shape) this.startsOver = true;
      if (this.startsOver) return { strokes, note, roll, pixels: null };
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

  saveWriting(): Promise<void> {
    return change('board', store => this.putWriting(store, unfinished)).catch(() => {});
  }

  private putWriting(store: IDBObjectStore, shape: string) {
    store.put(shape, 'shape'); store.put(pack(this.beingLaid ?? this.log.strokes), 'strokes');
    store.put(this.note, 'note'); store.put(this.view.roll, 'roll');
  }

  private async squeezed(tiles: readonly number[]) {
    const all: (readonly [number, Uint8Array])[] = [];
    for (let from = 0; from < tiles.length; from += tilesAtOnce) {
      all.push(...await Promise.all(tiles.slice(from, from + tilesAtOnce).map(async tile => [tile, await squeeze(await this.board.readTile(tile), 'gzip')] as const)));
    }
    return all;
  }

  private async write() {
    const { board, startsOver } = this, touched = [...board.touched];
    if (!touched.length && !startsOver) return;
    this.isSaving = true;
    board.touched.clear(); this.startsOver = false;
    try {
      await this.saveWriting();
      const tiles = await this.squeezed(touched);
      await change('board', store => {
        if (startsOver) store.clear();
        for (const [tile, bytes] of tiles) store.put(bytes, tile);
        store.put(board.trace.pack(), 'trace');
        this.putWriting(store, board.touched.size || this.startsOver || this.beingLaid ? unfinished : board.shape);
      });
    } catch (error) {
      touched.forEach(tile => board.touched.add(tile));
      this.startsOver ||= startsOver; this.sinceTouched = -10;
      throw error;
    } finally { this.isSaving = false; }
  }
}
