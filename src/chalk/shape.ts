import type { Pair, Place } from './layout';
import type { ChalkMake } from './makes';
import { Lumps } from './layout';
import { add, cross, minus, size, times, unit } from './vectors';

export interface Shape { places: number[]; normals: number[]; skins: number[]; corners: number[] }
export const emptyShape = (): Shape => ({ places: [], normals: [], skins: [], corners: [] });

export function panel(corners: readonly [Place, Place, Place, Place]): Shape {
  const facing = unit(cross(minus(corners[1], corners[0]), minus(corners[2], corners[0])));
  return { places: corners.flat(), normals: corners.flatMap(() => facing), skins: Array(8).fill(0), corners: [0, 1, 2, 0, 2, 3] };
}

export function roundedBox(half: Place, round: number, steps: number): Shape {
  const shape = emptyShape();
  const rows = [-1, 1].flatMap(side => Array.from({ length: steps + 1 }, (_, step) => {
    const share = side < 0 ? step / steps - 1 : step / steps;
    return { side, lean: Math.tan(share * Math.PI / 4) };
  }));
  const inner = half.map(part => part - round) as Place;
  for (const axis of [0, 1, 2]) for (const facing of [-1, 1]) {
    const across = (axis + 1) % 3, up = (axis + 2) % 3, base = shape.places.length / 3;
    for (const row of rows) for (const column of rows) {
      const way: Place = [0, 0, 0];
      way[axis] = facing; way[across] = column.lean; way[up] = row.lean;
      const normal = unit(way), corner: Place = [0, 0, 0];
      corner[axis] = facing * inner[axis]; corner[across] = column.side * inner[across]; corner[up] = row.side * inner[up];
      const place = add(corner, times(normal, round));
      shape.places.push(...place); shape.normals.push(...normal);
      const [wide, tall] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
      shape.skins.push(place[wide] / half[wide] / 2 + 0.5, place[tall] / half[tall] / 2 + 0.5);
    }
    stitch(shape, base, rows.length, rows.length, facing < 0);
  }
  return shape;
}

function stitch(shape: Shape, base: number, rows: number, columns: number, isTurned = false) {
  for (let row = 0; row < rows - 1; row++) for (let column = 0; column < columns - 1; column++) {
    const a = base + row * columns + column, b = a + 1, c = a + columns, d = c + 1;
    shape.corners.push(...(isTurned ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
  }
}

export function chalkStick(make: ChalkMake, seed: number): Shape {
  const { length, radius: thick } = make, uneven = 0.12 + 0.88 * make.grit, steps = 40, lumps = new Lumps(seed);
  const shaft = Math.max(8, Math.floor(length / 0.045)), snap = seed * 2.1;
  const worn: Pair[] = [[0, 0], [0, 0.30], [0.002, 0.58], [0.010, 0.80], [0.026, 0.93]];
  const broken: Pair[] = [0.98, 0.98, 0.90, 0.78, 0.64, 0.50, 0.36, 0.20, 0].map(wide => [length, wide]);
  const body = Array.from({ length: shaft + 1 }, (_, step): Pair => [0.05 + (length - 0.075) * step / shaft, 1]);
  const profile = [...worn, ...body, ...broken], shape = emptyShape();
  profile.forEach(([ringAlong, wide], index) => {
    const isBroken = index >= profile.length - broken.length, isWorn = index < worn.length, isFace = index > profile.length - broken.length;
    for (let step = 0; step <= steps; step++) {
      const angle = (step % steps) / steps * 2 * Math.PI, c = Math.cos(angle), s = Math.sin(angle), x = c * wide, y = s * wide;
      const rough = (lumps.fbm(c * 2 + ringAlong * 5 + 30, s * 2 + 30, 3) - 0.5) * uneven;
      const chipped = lumps.fbm(x * 3.1 + 60, y * 3.1 + 60, 2) - 0.5;
      const radius = thick * wide * (1 + rough * (isBroken ? 0.20 : isWorn ? 0.16 : 0.055));
      const slope = (x * Math.cos(snap) + y * Math.sin(snap)) * 0.020 * uneven;
      const along = isBroken ? length - 0.016 + slope + chipped * 0.038 * uneven
        : ringAlong + (isWorn ? rough * 0.03 + wide * 0.012 * Math.cos(angle - 1) : 0);
      shape.places.push(c * radius, s * radius, along);
      shape.skins.push(...(isFace ? [x * thick + 10, y * thick] : [step / steps, ringAlong]));
    }
  });
  stitch(shape, 0, profile.length, steps + 1);
  shape.normals = roundNormals(shape, profile.length, steps + 1);
  return shape;
}

function roundNormals({ places, corners }: Shape, rings: number, columns: number) {
  const at = (index: number): Place => [places[index * 3], places[index * 3 + 1], places[index * 3 + 2]];
  const sums = Array.from({ length: places.length / 3 }, (): Place => [0, 0, 0]);
  for (let corner = 0; corner < corners.length; corner += 3) {
    const [a, b, c] = corners.slice(corner, corner + 3), facing = cross(minus(at(b), at(a)), minus(at(c), at(a)));
    for (const slot of [a, b, c]) sums[slot] = add(sums[slot], facing);
  }
  for (let ring = 0; ring < rings; ring++) {
    const first = ring * columns, last = first + columns - 1;
    sums[first] = sums[last] = add(sums[first], sums[last]);
  }
  return sums.flatMap((sum, index): Place => size(sum) > 0 ? unit(sum) : [0, 0, index < sums.length / 2 ? -1 : 1]);
}
