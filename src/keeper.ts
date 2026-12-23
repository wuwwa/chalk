import type { ChalkBoard } from './chalk/board';
import type { ChalkView } from './chalk/view';
import type { Stroke, StrokeLog } from './chalk/strokes';
import { pack, squeeze, unpack, unsqueeze } from './letter';
import { change, readAll } from './storage';

const quietFor = 0.7, tilesAtOnce = 4, unfinished = 'unfinished';
interface Pixels { tiles: [tile: number, bytes: Uint8Array][]; trace: Uint8Array }
export interface Kept { strokes: Stroke[]; note: string | null; roll: number; across: number; isWiped: boolean; pixels: Pixels | null }

export class Keeper {
  note: string | null = null;
  beingLaid: readonly Stroke[] | null = null;
  private saving: Promise<void> = Promise.resolve();
  private sinceTouched = 0;
  private isSaving = false;
  private startsOver = false;
  private isOn = false;
  private savedRevision = 0;
  private finishedRevision = -1;
  private sinceWriting = 0;
  private writingPause = 1;
  private isFailing = false;

  constructor(private readonly board: ChalkBoard, private readonly log: StrokeLog, private readonly view: ChalkView, private readonly onFailing: () => void) {}

  async load(): Promise<Kept | null> {
    const found = await readAll('board');
    this.isOn = true;
    try {
      if (!found.has('strokes')) return null;
      const strokes = unpack(found.get('strokes')), note = found.get('note') ?? null, roll = Number(found.get('roll')) || 0, across = Number(found.get('across')) || 0, isWiped = !!found.get('wiped');
      if (found.get('shape') !== this.board.shape) this.startsOver = true;
      if (this.startsOver) return { strokes, note, roll, across, isWiped, pixels: null };
      const tiles = await Promise.all([...found].filter(([key]) => typeof key === 'number').map(async ([key, bytes]): Promise<[number, Uint8Array]> => [key as number, await unsqueeze(bytes, Infinity, 'gzip')]));
      return { strokes, note, roll, across, isWiped, pixels: { tiles, trace: found.get('trace') } };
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
    this.sinceWriting += dt;
    if (!this.beingLaid && this.savedRevision !== this.log.revision && this.sinceWriting > this.writingPause) void this.saveWriting();
    if (this.sinceTouched > quietFor && !this.isSaving && (this.startsOver || this.board.touched.size)) void this.save();
  }

  save(): Promise<void> {
    return this.saving = this.saving.then(() => this.write()).catch(() => {});
  }

  saveWriting(): Promise<void> {
    if (!this.isOn) return Promise.resolve();
    this.sinceWriting = 0; this.savedRevision = this.log.revision;
    const shape = this.isFinished ? this.board.shape : unfinished;
    return change('board', store => this.putWriting(store, shape)).then(() => { this.isFailing = false; }, () => this.failed());
  }

  markSaved() { this.savedRevision = this.finishedRevision = this.log.revision; }
  private get isFinished() { return !this.beingLaid && !this.isSaving && !this.startsOver && !this.board.touched.size && this.finishedRevision === this.log.revision; }

  get hasUnsaved() { return this.isOn && !this.beingLaid && (this.savedRevision !== this.log.revision || this.startsOver || this.board.touched.size > 0); }

  stop() { this.isOn = false; }

  private failed() {
    this.savedRevision = -1; this.sinceWriting = -10;
    if (!this.isFailing && this.isOn) this.onFailing();
    this.isFailing = true;
  }

  private putWriting(store: IDBObjectStore, shape: string) {
    const begun = performance.now(), strokes = pack(this.beingLaid ?? this.log.strokes);
    this.writingPause = Math.max(1, (performance.now() - begun) / 10);
    store.put(shape, 'shape'); store.put(strokes, 'strokes');
    store.put(this.note, 'note'); store.put(this.view.roll, 'roll'); store.put(this.view.centre[0], 'across'); store.put(this.board.isWiped, 'wiped');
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
    if (!this.isOn || (!touched.length && !startsOver)) return;
    this.isSaving = true;
    board.touched.clear(); this.startsOver = false;
    try {
      await this.saveWriting();
      if (this.isFailing) throw new Error('The board could not be saved.');
      const tiles = await this.squeezed(touched);
      if (!this.isOn) return;
      await change('board', store => {
        if (startsOver) store.clear();
        for (const [tile, bytes] of tiles) store.put(bytes, tile);
        store.put(board.trace.pack(), 'trace');
        const isFinished = !board.touched.size && !this.startsOver && !this.beingLaid;
        this.putWriting(store, isFinished ? board.shape : unfinished);
        if (isFinished) this.finishedRevision = this.log.revision;
      });
    } catch (error) {
      touched.forEach(tile => board.touched.add(tile));
      this.finishedRevision = -1; this.startsOver ||= startsOver; this.sinceTouched = -10;
      throw error;
    } finally { this.isSaving = false; }
  }
}
