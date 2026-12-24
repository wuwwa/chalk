const key = 'chalk-crossing', freshFor = 15_000, stillQuality = 0.9, sketchPixels = 200_000;

interface Sketch { width: number; height: number; colours: string }
export interface Standing { across: number; height: number; roll: number }
export interface Crossing extends Standing { to: string; held: number; still: string; sketch: Sketch }

const lettersOf = (bytes: Uint8Array) => { let letters = ''; for (let at = 0; at < bytes.length; at += 8192) letters += String.fromCharCode(...bytes.subarray(at, at + 8192)); return letters; };
const bytesOf = (text: string) => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));

function blank(width: number, height: number) {
  const sheet = document.createElement('canvas');
  sheet.width = width; sheet.height = height;
  return { sheet, ink: sheet.getContext('2d', { willReadFrequently: true })! };
}

function sketchOf(canvas: HTMLCanvasElement): Sketch {
  const scale = Math.min(1, Math.sqrt(sketchPixels / (canvas.width * canvas.height))), width = Math.round(canvas.width * scale), height = Math.round(canvas.height * scale);
  const { ink } = blank(width, height);
  ink.drawImage(canvas, 0, 0, width, height);
  const { data } = ink.getImageData(0, 0, width, height), colours = new Uint8Array(width * height * 3);
  for (let from = 0, to = 0; from < data.length; from += 4) { colours[to++] = data[from]; colours[to++] = data[from + 1]; colours[to++] = data[from + 2]; }
  return { width, height, colours: btoa(lettersOf(colours)) };
}

function drawn({ width, height, colours }: Sketch) {
  const { sheet, ink } = blank(width, height), picture = ink.createImageData(width, height), bytes = bytesOf(colours);
  for (let from = 0, to = 0; to < picture.data.length; to += 4) { picture.data[to] = bytes[from++]; picture.data[to + 1] = bytes[from++]; picture.data[to + 2] = bytes[from++]; picture.data[to + 3] = 255; }
  ink.putImageData(picture, 0, 0);
  return sheet;
}

export function crossTo(name: string, { across, height, roll }: Standing, held: number, canvas: HTMLCanvasElement) {
  try {
    const still = canvas.toDataURL('image/jpeg', stillQuality), crossing: Crossing = { to: name, across, height, roll, held, still, sketch: sketchOf(canvas) };
    sessionStorage.setItem(key, JSON.stringify({ ...crossing, at: Date.now() }));
  } catch { try { sessionStorage.removeItem(key); } catch {} }
  location.hash = name;
}

export function crossingInto(name: string): Crossing | null {
  try {
    const stored = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const crossing = stored && JSON.parse(stored);
    return crossing && crossing.to === name && Date.now() - crossing.at < freshFor ? crossing : null;
  } catch { return null; }
}

export function lookOf({ sketch, still }: Crossing): { look: HTMLCanvasElement; sharpened: Promise<void> } {
  const look = drawn(sketch), sharp = new Image();
  sharp.src = URL.createObjectURL(new Blob([bytesOf(still.slice(still.indexOf(',') + 1))], { type: 'image/jpeg' }));
  const sharpened = sharp.decode().then(() => { look.width = sharp.naturalWidth; look.height = sharp.naturalHeight; look.getContext('2d')!.drawImage(sharp, 0, 0); });
  return { look, sharpened: sharpened.finally(() => URL.revokeObjectURL(sharp.src)) };
}
