import { chalks, clamp, gap, layout, smooth, type Pair } from './layout';
import { regionOf, slate, type Region } from './slates';
import type { Stroke } from './strokes';

const lineWidth = 0.08, thinnest = 3, rubbedOut = 0.86, solid = 1, grit = 0.42;

export function printOf(strokes: readonly Stroke[]): { print: Uint8Array<ArrayBuffer>; region: Region } {
  const region = regionOf(boundsOfWriting(strokes)), { printWidth, printHeight } = slate;
  const sheet = document.createElement('canvas');
  sheet.width = printWidth; sheet.height = printHeight;
  const ink = sheet.getContext('2d', { willReadFrequently: true })!, scale = printWidth / (region.high[0] - region.low[0]);
  ink.lineCap = ink.lineJoin = 'round';
  for (const { tool, touches } of strokes) {
    const chalk = chalks[tool], place = ([x, y]: Pair): Pair => [(x - region.low[0]) * scale, (y - region.low[1]) * scale];
    ink.globalCompositeOperation = chalk ? 'source-over' : 'destination-out';
    ink.globalAlpha = chalk ? solid : rubbedOut;
    ink.strokeStyle = chalk ? `rgb(${chalk.colour.map(part => Math.round(clamp(part, 0, 1) * 255)).join(' ')})` : '#000';
    ink.lineWidth = chalk ? Math.max(thinnest, lineWidth * scale) : layout.eraserHalf[0] * 1.7 * rubWidth(touches) * scale;
    if (chalk && !isDot(touches)) { drawPressed(ink, touches.map(touch => ({ at: place(touch.place), press: touch.press }))); continue; }
    ink.beginPath();
    touches.forEach((touch, index) => { if (index) ink.lineTo(...place(touch.place)); else ink.moveTo(...place(touch.place)); });
    if (isDot(touches)) ink.lineTo(...place([touches[0].place[0] + 0.01, touches[0].place[1]]));
    ink.stroke();
  }
  return { print: gritty(ink.getImageData(0, 0, printWidth, printHeight).data), region };
}

function drawPressed(ink: CanvasRenderingContext2D, points: { at: Pair; press: number }[]) {
  const full = ink.lineWidth;
  points.slice(1).forEach(({ at, press }, index) => {
    ink.lineWidth = full * (0.72 + 0.62 * press);
    ink.beginPath(); ink.moveTo(...points[index].at); ink.lineTo(...at); ink.stroke();
  });
}
const rubWidth = (touches: Stroke['touches']) => 0.5 + 0.5 * smooth(0.5, 1.1, Math.max(...touches.map(({ place }) => gap(place, touches[0].place))));
const isDot = (touches: Stroke['touches']) => touches.every(({ place }) => gap(place, touches[0].place) < 0.01);

function gritty(pixels: Uint8ClampedArray) {
  const print = new Uint8Array(pixels.length);
  let seed = 7;
  for (let at = 0; at < pixels.length; at += 4) {
    seed = seed * 16807 % 2147483647;
    const cover = pixels[at + 3] / 255 * (1 - grit * (seed / 2147483647) ** 2);
    for (let part = 0; part < 3; part++) print[at + part] = pixels[at + part] * cover;
    print[at + 3] = cover * 255;
  }
  return print;
}

function boundsOfWriting(strokes: readonly Stroke[]): [Pair, Pair] {
  const written = strokes.filter(({ tool }) => tool < chalks.length), places = (written.length ? written : strokes).flatMap(({ touches }) => touches.map(({ place }) => place));
  const ends = (axis: 0 | 1, pick: (a: number, b: number) => number) => places.reduce((best, place) => pick(best, place[axis]), places[0][axis]);
  return [[ends(0, Math.min), ends(1, Math.min)], [ends(0, Math.max), ends(1, Math.max)]];
}
