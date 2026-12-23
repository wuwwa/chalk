import type { Pair, Place } from './layout';
import { emptyShape } from './shape';
import { add, cross, dot, minus, size, times, unit } from './vectors';

export const skins = { chairWood: 0, deskWood: 1, steel: 2, clockFace: 3, enamel: 4, brass: 5, glass: 6, skirting: 7, plaster: 8, hollow: 9 };
export type Skin = keyof typeof skins;
export type Posed = (local: Place) => Place;
export const unposed: Posed = local => local;
const skinStride = 100, turnFull = 2 * Math.PI;

export class RoomBar {
  constructor(readonly path: Place[], readonly halves: Pair[], readonly look: { across?: Place; round?: number; skin?: Skin } = {}) {}
  halvesAt(share: number): Pair {
    if (this.halves.length === 1) return this.halves[0];
    const place = share * (this.halves.length - 1), low = Math.min(Math.floor(place), this.halves.length - 2), t = place - low;
    const a = this.halves[low], b = this.halves[low + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
}

export function curve(points: Place[], steps: number): Place[] {
  return Array.from({ length: steps + 1 }, (_, step) => {
    const place = step / steps * (points.length - 1), index = Math.min(Math.floor(place), points.length - 2), t = place - index;
    const a = points[Math.max(0, index - 1)], b = points[index], c = points[index + 1], d = points[Math.min(points.length - 1, index + 2)];
    return b.map((middle, axis) => middle + 0.5 * ((c[axis] - a[axis]) * t
      + (2 * a[axis] - 5 * middle + 4 * c[axis] - d[axis]) * t * t
      + (3 * middle - a[axis] - 3 * c[axis] + d[axis]) * t * t * t)) as Place;
  });
}

interface Corner { place: Place; skin: Pair }

function outline([wide, tall]: Pair, round: number): Pair[] {
  const radius = Math.min(wide, tall) * round;
  return Array.from({ length: 20 }, (_, step) => {
    const angle = (step + 0.5) / 20 * turnFull, x = Math.cos(angle), y = Math.sin(angle);
    return [Math.sign(x) * (wide - radius) + x * radius, Math.sign(y) * (tall - radius) + y * radius];
  });
}

export class RoomMesh {
  readonly shape = emptyShape();

  sweep(bar: RoomBar, pose: Posed = unposed) {
    const { path } = bar, last = path.length - 1, { across = [1, 0, 0], round = 1, skin = 'chairWood' } = bar.look;
    const rows: Corner[][] = [];
    path.forEach((middle, index) => {
      const along = unit(minus(path[Math.min(last, index + 1)], path[Math.max(0, index - 1)]));
      const wide = unit(minus(across, times(along, dot(across, along)))), deep = cross(along, wide);
      const halves = bar.halvesAt(index / last), travelled = size(minus(middle, path[0]));
      const bevel = Math.min(0.05, Math.min(...halves) * 0.4), shrunk = 1 - bevel / Math.max(...halves);
      const ring = (scale: number, shift: number) => outline(halves, round).map(([x, y]): Corner => ({
        place: pose(add(add(middle, times(along, shift)), times(add(times(wide, x), times(deep, y)), scale))),
        skin: [skins[skin] * skinStride + x + y * 0.7, travelled + shift],
      }));
      if (index === 0) rows.push(ring(0, 0), ring(shrunk, 0), ring(1, bevel));
      if (index > 0 && index < last) rows.push(ring(1, 0));
      if (index === last) rows.push(ring(1, -bevel), ring(shrunk, 0), ring(0, 0));
    });
    this.add(rows);
  }

  box(centre: Place, [x, y, z]: Place, skin: Skin, { lean = 0, edge = 0.3, pose = unposed }: { lean?: number; edge?: number; pose?: Posed } = {}) {
    this.sweep(new RoomBar([minus(centre, [x, 0, 0]), add(centre, [x, 0, 0])], [[z, y]], { across: [0, Math.sin(lean), Math.cos(lean)], round: edge, skin }), pose);
  }

  turned(profile: Pair[], centre: Place, axis: Place, side: Place, steps: number, skin: Skin) {
    const other = cross(axis, side);
    this.add(profile.map(([radius, along]) => Array.from({ length: steps }, (_, step): Corner => {
      const angle = step / steps * turnFull, x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      return { place: add(add(centre, times(axis, along)), add(times(side, x), times(other, y))), skin: [skins[skin] * skinStride + x, y] };
    })));
  }

  seat(width: number, depth: number, top: number, thickness: number, skin: Skin, pose: Posed) {
    const rings: Pair[] = [[0, 0], [0.3, 0], [0.6, 0], [0.82, 0], [0.95, 0.01], [1, 0.06], [1, thickness * 0.6], [0.93, thickness], [0, thickness]];
    const squared = (value: number) => Math.sign(value) * Math.abs(value) ** 0.55;
    this.add(rings.map(([scale, drop], index) => Array.from({ length: 40 }, (_, step): Corner => {
      const angle = step / 40 * turnFull, c = Math.cos(angle), s = Math.sin(angle), deep = squared(s);
      const x = squared(c) * width / 2 * (1 + 0.08 * deep) * scale, z = deep * depth / 2 * scale;
      const dish = index < 5 ? 0.12 * (1 - scale * scale) * (0.6 + 0.4 * Math.abs(c)) : 0;
      return { place: pose([x, top - drop - dish, z]), skin: [skins[skin] * skinStride + x, z] };
    })));
  }

  private add(rows: Corner[][]) {
    const across = rows[0].length, corners = rows.flat(), faces: Place[] = [];
    for (let row = 0; row < rows.length - 1; row++) for (let step = 0; step < across; step++) {
      const a = row * across + step, b = row * across + (step + 1) % across;
      faces.push([a, b, a + across], [b, b + across, a + across]);
    }
    const middle = times(corners.reduce((sum, corner) => add(sum, corner.place), [0, 0, 0] as Place), 1 / corners.length);
    const areas = faces.map(([a, b, c]) => cross(minus(corners[b].place, corners[a].place), minus(corners[c].place, corners[a].place)));
    const volume = faces.reduce((sum, face, index) => sum + dot(minus(corners[face[0]].place, middle), areas[index]), 0), sign = volume < 0 ? -1 : 1;
    const facings = corners.map((): Place => [0, 0, 0]);
    faces.forEach((face, index) => { for (const slot of face) facings[slot] = add(facings[slot], times(areas[index], sign)); });
    for (const end of [0, rows.length - 1]) {
      if (size(minus(corners[end * across].place, corners[end * across + across / 2].place)) >= 0.0001) continue;
      const whole = facings.slice(end * across, (end + 1) * across).reduce((sum, facing) => add(sum, facing), [0, 0, 0] as Place);
      for (let step = 0; step < across; step++) facings[end * across + step] = whole;
    }
    const base = this.shape.places.length / 3;
    for (const [index, corner] of corners.entries()) {
      this.shape.places.push(...corner.place); this.shape.skins.push(...corner.skin);
      this.shape.normals.push(...(size(facings[index]) > 0 ? unit(facings[index]) : [0, 1, 0]));
    }
    for (const [a, b, c] of faces) this.shape.corners.push(base + a, base + (sign > 0 ? b : c), base + (sign > 0 ? c : b));
  }
}
