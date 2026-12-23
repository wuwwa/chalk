import type { Stroke } from './chalk/strokes';
import { pack, squeeze, unpack, unsqueeze } from './letter';
import { slotCount } from './chalk/slates';
import { change, readAll } from './storage';

export interface Note { id: string; slot: number; strokes: Stroke[]; print: Uint8Array<ArrayBuffer> }
interface Stored { slot: number; strokes: Uint8Array; print: Uint8Array<ArrayBuffer> }

export class Notes {
  private readonly all = new Map<string, Note>();

  async load() {
    try {
      for (const [id, stored] of await readAll('notes')) {
        const { slot, strokes, print } = stored as Stored;
        this.all.set(String(id), { id: String(id), slot, strokes: unpack(strokes), print: await unsqueeze(print, Infinity, 'gzip') });
      }
    } catch (error) { console.error(error); }
    return [...this.all.values()];
  }

  get(id: string | null) { return id === null ? undefined : this.all.get(id); }
  at(slot: number) { return [...this.all.values()].find(note => note.slot === slot); }
  get freeSlot() { return Array.from({ length: slotCount }, (_, slot) => slot).find(slot => !this.at(slot)) ?? null; }

  async put(note: Note) {
    const stored: Stored = { slot: note.slot, strokes: pack(note.strokes), print: await squeeze(note.print, 'gzip') };
    await change('notes', store => { store.put(stored, note.id); });
    this.all.set(note.id, note);
  }

  async remove({ id }: Note) {
    this.all.delete(id);
    await change('notes', store => { store.delete(id); });
  }
}
