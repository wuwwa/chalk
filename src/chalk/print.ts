import { clamp, gap, layout, smooth, type Pair } from './layout';
import { makeOf, smoothWhite, type ChalkMake } from './makes';
import type { Page } from './pages';
import { regionAround, regionOf, slate, type Region } from './slates';
import type { Stroke } from './strokes';

const lineWidth = 0.08, thinnest = 3, thinShare = 1.4, softShare = 1.9, outlineWidth = 0.1, colouredWidth = 0.17, rubbedOut = 0.97, solid = 1, grit = 0.42;

const widthOf = ({ kind, mark }: ChalkMake) => kind === 'soft' ? mark * softShare : kind === 'thin' ? mark * thinShare : lineWidth;
const inkOf = ({ colour }: ChalkMake) => `rgb(${colour.map(part => Math.round(clamp(part, 0, 1) * 255)).join(' ')})`;

export function printOf(strokes: readonly Stroke[], page: Page | null = null): { print: Uint8Array<ArrayBuffer>; region: Region } {
  const region = page ? regionAround(page.low, page.high) : regionOf(writing(strokes)), { printWidth, printHeight } = slate;
  const sheet = document.createElement('canvas');
  sheet.width = printWidth; sheet.height = printHeight;
  const ink = sheet.getContext('2d', { willReadFrequently: true })!, scale = printWidth / (region.high[0] - region.low[0]);
  const place = ([x, y]: Pair): Pair => [(x - region.low[0]) * scale, (y - region.low[1]) * scale];
  ink.lineCap = ink.lineJoin = 'round';
  for (const { tool, touches } of strokes) {
    const chalk = makeOf(tool);
    ink.globalCompositeOperation = chalk ? 'source-over' : 'destination-out';
    ink.globalAlpha = chalk ? solid : rubbedOut;
    ink.strokeStyle = chalk ? inkOf(chalk) : '#000';
    ink.lineWidth = chalk ? Math.max(thinnest, widthOf(chalk) * scale) : layout.eraserHalf[0] * 1.7 * rubWidth(touches) * scale;
    if (chalk && page) { ink.globalAlpha = clamp(0.25 + 1.1 * pressOf(touches), 0, 0.92); ink.lineWidth = (chalk.tilts ? colouredWidth : widthOf(chalk)) * scale; }
    else if (chalk && !isDot(touches)) { drawPressed(ink, touches.map(touch => ({ at: place(touch.place), press: touch.press }))); continue; }
    ink.beginPath();
    touches.forEach((touch, index) => { if (index) ink.lineTo(...place(touch.place)); else ink.moveTo(...place(touch.place)); });
    if (isDot(touches)) ink.lineTo(...place([touches[0].place[0] + 0.01, touches[0].place[1]]));
    ink.stroke();
  }
  if (page) drawOutline(ink, page.lines.map(line => line.map(place)), outlineWidth * scale);
  return { print: gritty(ink.getImageData(0, 0, printWidth, printHeight).data), region };
}

function drawOutline(ink: CanvasRenderingContext2D, lines: readonly Pair[][], width: number) {
  ink.globalCompositeOperation = 'source-over'; ink.globalAlpha = 1;
  ink.strokeStyle = inkOf(smoothWhite); ink.lineWidth = width;
  ink.beginPath();
  for (const line of lines) line.forEach((at, index) => { if (index) ink.lineTo(...at); else ink.moveTo(...at); });
  ink.stroke();
}

function drawPressed(ink: CanvasRenderingContext2D, points: { at: Pair; press: number }[]) {
  const full = ink.lineWidth;
  points.slice(1).forEach(({ at, press }, index) => {
    ink.lineWidth = full * (0.72 + 0.62 * press);
    ink.beginPath(); ink.moveTo(...points[index].at); ink.lineTo(...at); ink.stroke();
  });
}
const rubWidth = (touches: Stroke['touches']) => 0.5 + 0.5 * smooth(0.5, 1.1, Math.max(...touches.map(({ place }) => gap(place, touches[0].place))));
const pressOf = (touches: Stroke['touches']) => touches.reduce((sum, { press }) => sum + press, 0) / touches.length;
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

function writing(strokes: readonly Stroke[]) {
  const written = strokes.filter(({ tool }) => makeOf(tool));
  return written.length ? written : strokes;
}
