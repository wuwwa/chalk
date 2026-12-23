import type { Stroke } from './chalk/strokes';
import { pack, unpack } from './letter';
import { slotCount } from './chalk/slates';
import { change, readAll } from './storage';

export interface Note { id: string; slot: number | null; strokes: Stroke[] }
interface Stored { slot: number | null; strokes: Uint8Array }

export class Notes {
  private readonly all = new Map<string, Note>();
  private readonly reserved = new Set<number>();

  async load() {
    const found = await readAll('notes'), homeless: Note[] = [];
    for (const [id, stored] of found) {
      const note = this.opened(String(id), stored as Stored);
      if (!note) continue;
      if (note.slot !== null && this.at(note.slot)) note.slot = null;
      this.all.set(note.id, note);
      if (note.slot === null) homeless.push(note);
    }
    for (const note of homeless) note.slot = this.freeSlot;
  }

  private opened(id: string, { slot, strokes }: Stored): Note | null {
    try { return { id, slot: slot !== null && slot < slotCount ? slot : null, strokes: unpack(strokes) }; }
    catch (error) {
      console.error(error);
      if (slot !== null) this.reserved.add(slot);
      return null;
    }
  }

  get hung() { return [...this.all.values()].filter(note => note.slot !== null); }
  get(id: string | null) { return id === null ? undefined : this.all.get(id); }
  at(slot: number) { return [...this.all.values()].find(note => note.slot === slot); }
  get freeSlot() { return Array.from({ length: slotCount }, (_, slot) => slot).find(slot => !this.at(slot) && !this.reserved.has(slot)) ?? null; }

  async put(note: Note, evicted?: Note) {
    const stored = stowed(note), moved = evicted && stowed({ ...evicted, slot: null });
    await change('notes', store => {
      store.put(stored, note.id);
      if (moved) store.put(moved, evicted.id);
    });
    if (evicted) evicted.slot = null;
    this.all.set(note.id, note);
  }

  async remove({ id }: Note) {
    this.all.delete(id);
    await change('notes', store => { store.delete(id); });
  }
}

function stowed({ slot, strokes }: Note): Stored {
  return { slot, strokes: pack(strokes) };
}
