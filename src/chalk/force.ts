import { clamp, gap, smooth, toward, type Pair } from './layout';

const plain = 0.48, poundWithin = 0.6, poundReach = 0.09, tapsBeforePounding = 3, leanAfter = 0.16;

export class ChalkForce {
  press = plain;
  lightness = 1;
  script: { press: number; isStill: boolean } | null = null;
  private lean = 0;
  private usualRadius = 0;
  private radius = 0;
  private pencil: number | null = null;
  private still = 0;
  private pounds = 0;
  private sinceTap = 10;
  private lastTap: Pair = [0, 0];

  touched(radius: number, pencil: number | null) {
    this.radius = radius; this.pencil = pencil;
    if (!this.usualRadius) this.usualRadius = radius;
  }
  vented() { this.pounds = 1; }
  wait(dt: number) { this.sinceTap += dt; if (this.sinceTap > poundWithin * 2) this.pounds = 0; }
  tapped(place: Pair) { this.sinceTap = 0; this.lastTap = place; }

  land(place: Pair, sinceLift: number, scale: number) {
    if (this.script) return this.press = this.script.press;
    const isPounding = this.sinceTap < poundWithin && gap(place, this.lastTap) < poundReach * scale;
    this.pounds = isPounding ? this.pounds + 1 : 0;
    const power = this.pounds >= tapsBeforePounding ? 0.62 + 0.15 * (this.pounds - tapsBeforePounding) : (0.34 + 0.24 * smooth(0.25, 1.2, sinceLift)) * this.lightness;
    this.still = this.lean = 0;
    this.press = clamp(Math.max(power, (this.pencil ?? 0) * this.lightness), 0.12, 1);
    return this.press;
  }

  private get flattened() { return this.usualRadius > 0 ? clamp((this.radius / this.usualRadius - 1) / 0.34, -1, 1) : 0; }

  update(pace: number, moved: number, dt: number) {
    if (dt <= 0) return;
    if (this.script) { this.press = this.script.press; return; }
    this.usualRadius += (this.radius - this.usualRadius) * toward(0.22, dt);
    this.still = pace < 0.7 ? this.still + dt : 0;
    if (this.still > leanAfter) this.lean = Math.min(1, this.lean + dt / 0.5); else this.lean *= Math.exp(-moved * 0.55 - dt * 0.25);
    let goal = plain + 0.10 * (1 - smooth(1, 6, pace)) - 0.42 * smooth(3, 26, pace) + 0.55 * this.flattened;
    goal *= this.lightness;
    goal = Math.max(goal, goal + (1 - goal) * this.lean);
    if (this.pencil !== null) goal = this.pencil * this.lightness;
    this.press += (clamp(goal, 0.04, 1) - this.press) * toward(goal > this.press ? 13 : 42, dt);
  }

  get isGrinding() { return this.script ? this.script.isStill : this.still > leanAfter && this.lean < 1; }
}
