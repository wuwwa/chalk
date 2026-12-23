import type { Place } from './layout';

export type Turn = [number, number, number, number];
export const still: Turn = [0, 0, 0, 1];

export const add = (a: Place, b: Place): Place => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a: Place, b: Place): Place => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: Place, by: number): Place => [a[0] * by, a[1] * by, a[2] * by];
export const dot = (a: Place, b: Place) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Place, b: Place): Place => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: Place) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Place): Place => times(a, 1 / (size(a) || 1));
export const blend = (a: Place, b: Place, t: number): Place => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function around(axis: Place, angle: number): Turn {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

export function after(a: Turn, b: Turn): Turn {
  const turn: Turn = [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const length = Math.hypot(...turn);
  return turn.map(part => part / length) as Turn;
}

export function between(from: Place, to: Place): Turn {
  const lean = dot(from, to);
  if (lean < -0.99999) return around(unit(cross(from, Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), Math.PI);
  const [x, y, z] = cross(from, to), length = Math.hypot(x, y, z, 1 + lean);
  return [x / length, y / length, z / length, (1 + lean) / length];
}

export function turned(turn: Turn, place: Place): Place {
  const axis: Place = [turn[0], turn[1], turn[2]], twice = times(cross(axis, place), 2);
  return add(add(place, times(twice, turn[3])), cross(axis, twice));
}

export function swung(from: Place, to: Place, share: number): Place {
  const axis = cross(from, to), sine = size(axis);
  if (sine < 1e-6) return share < 0.5 ? from : to;
  return unit(turned(around(times(axis, 1 / sine), Math.atan2(sine, dot(from, to)) * share), from));
}
