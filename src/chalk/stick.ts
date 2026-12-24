import { clamp, layout, smooth, toward, type Pair, type Place } from './layout';
import type { ChalkMake } from './makes';
import type { Spot } from './tray';
import { add, after, around, between, blend, swung, times, unit, type Turn } from './vectors';

export interface Pose { tip: Place; axis: Place }
type Course = 'resting' | 'striking' | 'drawing' | 'carried' | 'waiting' | 'homing';

const swingPull = 0.022, mostSwing = 0.46, swingSpring = 150, swingDamp = 17, armSweep = 0.27;
const strikeTime = 0.033, pickedUpClock = 0.55, homeTime = 0.42, shortest = 0.24, wearPerUnit = 0.0032;

export const restingAt = ({ x, length, yaw, depth }: Spot, { radius }: ChalkMake): Pose => ({ tip: [x - length / 2, layout.ledgeTop + radius, layout.restDepth + depth], axis: unit([1, 0, yaw]) });

function moved(from: Pose, to: Pose, t: number, lift = 0): Pose {
  const tip = blend(from.tip, to.tip, t);
  tip[2] += lift * 4 * t * (1 - t);
  return { tip, axis: swung(from.axis, to.axis, t) };
}

export const followRate = (following: number) => 9 + 34 * smooth(0, 0.35, following);

export class ChalkStick {
  length: number;
  course: Course = 'resting';
  ready: Place | null = null;
  following = 0;
  pose: Pose;
  private from: Pose;
  private lean = 0;
  private clock = 0;
  sweep = { middle: 0, edge: 1 };
  private swing: Pair = [0, 0];
  private swingSpeed: Pair = [0, 0];
  private lastReady: Place | null = null;

  constructor(readonly tool: number, readonly make: ChalkMake, public spot: Spot) {
    this.length = spot.length;
    this.pose = this.from = this.rest;
  }

  private get rest() { return restingAt(this.spot, this.make); }
  get butt() { return add(this.pose.tip, times(this.pose.axis, this.length)); }
  get isFree() { return this.course === 'resting' || this.course === 'waiting' || this.course === 'homing'; }
  get isStub() { return this.length < 0.27; }

  comeFrom(spot: Spot) {
    this.spot = spot; this.length = spot.length;
    this.pose = this.rest; this.set('resting');
  }

  laidDown(look: () => void) {
    const { pose } = this;
    this.pose = this.rest;
    look();
    this.pose = pose;
  }

  private set(course: Course) { this.course = course; this.from = this.pose; this.clock = 0; }
  strike() { this.set('striking'); }
  carry() { this.set('carried'); }
  release() {
    const isPickedUp = this.course === 'carried' || this.course === 'resting' || this.course === 'homing';
    this.set('waiting');
    if (isPickedUp) this.clock = pickedUpClock;
  }
  putAway() { if (this.course === 'waiting') this.set('homing'); }
  holdReady() { this.set('waiting'); this.clock = 1; this.pose = this.ready ? { tip: this.ready, axis: layout.heldAxis } : this.rest; }

  snap() {
    const lost = this.length * 0.45;
    this.length = Math.max(shortest, this.length - lost);
    return lost;
  }
  wear(distance: number) { this.length = Math.max(shortest, this.length - wearPerUnit * distance * (0.3 + 0.7 * this.make.grit)); }

  private trail(shift: Pair, dt: number) {
    if (dt <= 0) return;
    const pace = Math.hypot(...shift) / dt, share = pace > 0 ? Math.min(swingPull, mostSwing / pace) / dt : 0;
    for (const axis of [0, 1]) {
      this.swingSpeed[axis] += ((shift[axis] * share - this.swing[axis]) * swingSpring - this.swingSpeed[axis] * swingDamp) * dt;
      this.swing[axis] += this.swingSpeed[axis] * dt;
    }
  }

  private heldAt([across, up]: Pair): Place {
    const [x, y, z] = blend(layout.heldAxis, layout.sideAxis, this.lean), turn = -armSweep * clamp((across - this.sweep.middle) / this.sweep.edge, -1, 1);
    const wayX = x * Math.cos(turn) - y * Math.sin(turn) - this.swing[0], wayY = x * Math.sin(turn) + y * Math.cos(turn) - this.swing[1];
    const [axisX, axisY, axisZ] = unit([wayX, wayY, z]), lowest = -Math.max(0, up - layout.ledgeTop - this.make.radius) / this.length;
    if (axisY >= lowest) return [axisX, axisY, axisZ];
    const level = Math.sqrt((1 - lowest * lowest) / (axisX * axisX + axisZ * axisZ));
    return [axisX * level, lowest, axisZ * level];
  }

  update(dt: number, target: Pair = [0, 0], shift: Pair = [0, 0], side = 0): boolean {
    this.clock += dt;
    const { ready, lastReady } = this, isFollowing = this.course === 'waiting' && this.following > 0 && !!ready;
    this.lastReady = ready;
    this.trail(isFollowing && lastReady ? [ready[0] - lastReady[0], ready[1] - lastReady[1]] : shift, dt);
    this.lean += (side - this.lean) * toward(16, dt);
    const held: Pose = { tip: [...target, 0], axis: this.heldAt(isFollowing ? [ready[0], ready[1]] : target) };
    switch (this.course) {
      case 'resting': this.pose = this.rest; return false;
      case 'striking': {
        const t = Math.min(1, this.clock / strikeTime);
        this.pose = moved(this.from, held, t * t, 0.12);
        if (t < 1) return false;
        this.course = 'drawing';
        return true;
      }
      case 'drawing': this.pose = held; return false;
      case 'carried': this.pose = moved(this.pose, { tip: [...target, 0.42], axis: held.axis }, toward(26, dt)); return false;
      case 'waiting': {
        const axis = unit(add(layout.heldAxis, [0.1, 0.1, 0]));
        if (this.following && this.ready) { this.pose = moved(this.pose, { tip: this.ready, axis: held.axis }, toward(followRate(this.following), dt)); return false; }
        this.pose = this.clock < 0.4 ? moved(this.from, { tip: add(this.from.tip, [0.12, 0.02, 0.5]), axis }, smooth(0, 0.2, this.clock))
          : moved(this.pose, this.ready ? { tip: this.ready, axis } : this.rest, toward(4.5 * smooth(0.4, 0.9, this.clock), dt));
        return false;
      }
      case 'homing': {
        const t = Math.min(1, this.clock / homeTime);
        this.pose = moved(this.from, this.rest, smooth(0, 1, t), 0.45);
        if (t < 1) return false;
        if (this.isStub) this.length = this.make.length;
        this.spot.length = this.length;
        this.set('resting');
        return true;
      }
    }
  }
}

const tumble = unit([0.3, 0.5, 1]);

export class ChalkPiece {
  turn: Turn;
  hasLanded = false;
  constructor(readonly make: ChalkMake, readonly length: number, public place: Place, axis: Place, private speed: Place, private spin: number) {
    this.turn = between([0, 0, 1], axis);
  }
  get isGone() { return this.place[1] < layout.floorHeight; }
  update(dt: number) {
    this.hasLanded = false;
    this.speed[1] -= 13 * dt;
    this.place = add(this.place, times(this.speed, dt));
    this.turn = after(around(tumble, this.spin * dt), this.turn);
    const floor = layout.ledgeTop + layout.chalkRadius, [, y, z] = this.place;
    if (y >= floor || y <= floor - 0.4 || z >= layout.ledgeDepth || this.speed[1] >= 0) return;
    this.place[1] = floor;
    this.speed = [this.speed[0] * 0.7, -this.speed[1] * 0.32, this.speed[2] + 1.1];
    this.spin *= -0.6; this.hasLanded = true;
  }
}
