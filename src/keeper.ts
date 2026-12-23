import type { ChalkBoard } from './chalk/board';
import type { StrokeLog } from './chalk/strokes';
import { pack, squeeze, unpack, unsqueeze } from './letter';

const store = 'board', quietFor = 0.7;
interface Kept { shape: string; tiles: Map<number, Uint8Array>; trace: Uint8Array; strokes: Uint8Array }

function settled<Result>(request: IDBRequest<Result>) {
  return new Promise<Result>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
async function openShelf() {
  const opening = indexedDB.open('chalk', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore(store);
  return settled(opening);
}
function finished(work: IDBTransaction) {
  return new Promise<void>((resolve, reject) => { work.oncomplete = () => resolve(); work.onabort = work.onerror = () => reject(work.error); });
}

export class Keeper {
  private readonly shelf = openShelf();
  private saving: Promise<void> = Promise.resolve();
  private sinceTouched = 0;
  private isSaving = false;
  private startsOver = false;

  constructor(private readonly board: ChalkBoard, private readonly log: StrokeLog) {
    this.shelf.catch(() => {});
  }

  async load(): Promise<Kept | null> {
    try {
      const shelf = (await this.shelf).transaction(store).objectStore(store);
      const [keys, values] = await Promise.all([settled(shelf.getAllKeys()), settled(shelf.getAll())]);
      const found = new Map(keys.map((key, index) => [key, values[index]]));
      if (found.get('shape') !== this.board.shape) return null;
      const tiles = await Promise.all(keys.filter(key => typeof key === 'number').map(async key => [key, await unsqueeze(found.get(key), Infinity, 'gzip')] as const));
      return { shape: this.board.shape, tiles: new Map(tiles), trace: found.get('trace'), strokes: found.get('strokes') };
    } catch { return null; }
  }

  putBack({ tiles, trace, strokes }: Kept) {
    this.startsOver = false;
    for (const [tile, bytes] of tiles) this.board.writeTile(tile, bytes);
    this.board.trace.unpack(trace);
    this.log.strokes = unpack(strokes);
    this.board.touched.clear();
  }

  startOver() { this.board.touched.clear(); this.startsOver = true; }

  update(dt: number, isBusy: boolean) {
    this.sinceTouched = isBusy ? 0 : this.sinceTouched + dt;
    if (this.sinceTouched > quietFor && !this.isSaving && this.board.touched.size) void this.save();
  }

  save(): Promise<void> {
    return this.saving = this.saving.then(() => this.write()).catch(() => {});
  }

  forget(): Promise<void> {
    return this.saving = this.saving.then(async () => {
      if (!this.startsOver) return;
      this.startsOver = false;
      const work = (await this.shelf).transaction(store, 'readwrite');
      work.objectStore(store).clear();
      await finished(work);
    }).catch(() => {});
  }

  private async write() {
    const { board, log, startsOver } = this, touched = [...board.touched];
    if (!touched.length) return;
    this.isSaving = true;
    board.touched.clear(); this.startsOver = false;
    try {
      const trace = board.trace.pack(), strokes = pack(log.strokes);
      const tiles = await Promise.all(touched.map(async tile => [tile, await squeeze(await board.readTile(tile), 'gzip')] as const));
      const work = (await this.shelf).transaction(store, 'readwrite'), shelf = work.objectStore(store);
      if (startsOver) shelf.clear();
      for (const [tile, bytes] of tiles) shelf.put(bytes, tile);
      shelf.put(board.shape, 'shape'); shelf.put(trace, 'trace'); shelf.put(strokes, 'strokes');
      await finished(work);
    } catch (error) {
      touched.forEach(tile => board.touched.add(tile));
      this.startsOver ||= startsOver; this.sinceTouched = -10;
      throw error;
    } finally { this.isSaving = false; }
  }
}
