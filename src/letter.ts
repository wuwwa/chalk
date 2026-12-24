import { clamp, layout, type Pair } from './chalk/layout';
import { isTool } from './chalk/makes';
import { thinned, type Stroke, type Touch } from './chalk/strokes';

const version = 1, fineness = 100, ticks = 60, pressSteps = 63, longestPause = 3, farthestTurn = 1000;
const longestLink = 24_000, mostBytes = 400_000, coarser = [0, 0.02, 0.035, 0.05];
const mark = '#w=';

class Writer {
  readonly bytes: number[] = [];
  whole(value: number) {
    let left = Math.max(0, Math.round(value));
    while (left > 127) { this.bytes.push(left % 128 + 128); left = Math.floor(left / 128); }
    this.bytes.push(left);
  }
  signed(value: number) { this.whole(value < 0 ? -value * 2 - 1 : value * 2); }
}

class Reader {
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {}
  get isDone() { return this.at >= this.bytes.length; }
  whole() {
    let value = 0, scale = 1;
    for (let place = 0; place < 5; place++) {
      if (this.isDone) throw new Error('The letter ends early.');
      const byte = this.bytes[this.at++];
      value += byte % 128 * scale; scale *= 128;
      if (byte < 128) return value;
    }
    throw new Error('The letter is damaged.');
  }
  signed() { const value = this.whole(); return value % 2 ? -(value + 1) / 2 : value / 2; }
}

export function pack(strokes: readonly Stroke[]): Uint8Array<ArrayBuffer> {
  const writer = new Writer();
  let last: Pair = [0, 0];
  writer.whole(version);
  for (const { tool, pause, touches } of strokes) {
    writer.whole(tool); writer.whole(Math.min(pause, longestPause) * ticks); writer.whole(touches.length);
    const places = touches.map(({ place }) => place.map(part => Math.round(part * fineness)) as Pair);
    for (const axis of [0, 1]) places.forEach((place, index) => writer.signed(place[axis] - (index ? places[index - 1] : last)[axis]));
    for (const { after } of touches) writer.whole(after * ticks);
    for (const { press } of touches) writer.whole(clamp(press, 0, 1) * pressSteps);
    last = places[places.length - 1];
  }
  return new Uint8Array(writer.bytes);
}

export function unpack(bytes: Uint8Array): Stroke[] {
  const reader = new Reader(bytes), strokes: Stroke[] = [];
  let last: Pair = [0, 0];
  if (reader.whole() !== version) throw new Error('The letter is from another version.');
  while (!reader.isDone) {
    const tool = reader.whole(), pause = Math.min(longestPause, reader.whole() / ticks), count = reader.whole();
    if (!isTool(tool) || count < 1 || count > bytes.length) throw new Error('The letter is damaged.');
    const column = (read: () => number) => Array.from({ length: count }, read), begun = last;
    const along = (axis: number) => { let place = begun[axis]; return column(() => place += reader.signed()); };
    const across = along(0), up = along(1), afters = column(() => reader.whole()), presses = column(() => reader.whole());
    last = [across[count - 1], up[count - 1]];
    strokes.push({ tool, pause, touches: across.map((x, index): Touch => ({
      place: [
        clamp(x / fineness, layout.boardLeft, layout.boardLeft + layout.boardWidth),
        clamp(up[index] / fineness, -farthestTurn, farthestTurn),
      ],
      press: clamp(presses[index] / pressSteps, 0, 1), after: Math.min(longestPause, afters[index] / ticks),
    })) });
  }
  return strokes;
}

export async function squeeze(bytes: BlobPart, format: CompressionFormat = 'deflate-raw') {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer());
}

export async function unsqueeze(bytes: BlobPart, limit = Infinity, format: CompressionFormat = 'deflate-raw') {
  const source = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader(), parts: Uint8Array[] = [];
  let size = 0;
  for (let part = await source.read(); !part.done; part = await source.read()) {
    size += part.value.length;
    if (size > limit) { void source.cancel(); throw new Error('The letter is too long.'); }
    parts.push(part.value);
  }
  const whole = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
}

export async function linkTo(strokes: readonly Stroke[]): Promise<string | null> {
  for (const tolerance of coarser) {
    const lighter = tolerance ? strokes.map(stroke => ({ ...stroke, touches: thinned(stroke.touches, tolerance) })) : strokes;
    const text = btoa(Array.from(await squeeze(pack(lighter)), byte => String.fromCharCode(byte)).join(''));
    if (text.length <= longestLink) return `${location.origin}${location.pathname}${mark}${text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
  }
  return null;
}

export async function keepAnswer(strokes: readonly Stroke[]) {
  const link = await linkTo(strokes);
  if (link) history.replaceState(null, '', link);
}

export const hasLetter = () => location.hash.startsWith(mark);

export async function openLetter(): Promise<Stroke[]> {
  const text = atob(location.hash.slice(mark.length).replaceAll('-', '+').replaceAll('_', '/'));
  return unpack(await unsqueeze(Uint8Array.from(text, letter => letter.charCodeAt(0)), mostBytes));
}
