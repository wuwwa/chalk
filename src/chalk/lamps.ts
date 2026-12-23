import type { Pair, Place } from './layout';
import { lamp } from './room-props';
import { add, around, dot, minus, size, still, times, turned, unit, type Turn } from './vectors';

const pull = 7.4, drag = 0.42, widest = 0.42;

export class Lamp {
  private tilt: Pair = [0, 0];
  private speed: Pair = [0, 0];
  private isSwinging = false;
  constructor(readonly pivot: Place) {}

  get turn(): Turn {
    const [x, z] = this.tilt, lean = Math.hypot(x, z);
    return lean > 0.00001 ? around(unit([-z, 0, x]), lean) : still;
  }
  private get globe() { return add(this.pivot, turned(this.turn, [0, -lamp.drop, 0])); }

  nudge(eye: Place, way: Place) {
    const { globe } = this, far = dot(minus(globe, eye), way), nearest = add(eye, times(way, far));
    if (far <= 0 || size(minus(nearest, globe)) >= lamp.radius * 1.45) return false;
    const aside = (globe[0] - nearest[0]) / lamp.radius;
    this.speed[0] += (aside < 0 ? -1 : 1) * (0.62 + 0.38 * Math.min(1, Math.abs(aside))) * 0.85;
    this.speed[1] += way[2] * 0.25 * 0.85;
    this.isSwinging = true;
    return true;
  }

  update(dt: number) {
    if (!this.isSwinging || dt <= 0) return;
    const stiff = pull * (1 + Math.max(0, Math.hypot(...this.tilt) - widest) * 12);
    for (const axis of [0, 1]) {
      this.speed[axis] += (-this.tilt[axis] * stiff - this.speed[axis] * drag) * dt;
      this.tilt[axis] += this.speed[axis] * dt;
    }
    if (Math.hypot(...this.tilt) < 0.0004 && Math.hypot(...this.speed) < 0.001) this.isSwinging = false;
  }
}
