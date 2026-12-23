import { clamp, gap, layout, smooth, toward, type Pair, type Place } from './layout';
import { add, cross, minus, times, unit } from './vectors';

const nearSlope = layout.viewHeight / 2 / layout.distance, farSlope = 0.52, closest = 3.2, farthest = 54, wallHeight = 19, widest = layout.boardWidth + 2.4;

export class ChalkView {
  centre: Pair = [0, 0];
  height = layout.viewHeight;
  aspect = 0.46;
  isCalm = false;
  private speed: Pair = [0, 0];
  private zoomSpeed = 0;
  private grip: { place: Pair; spread: number; height: number } | null = null;
  private fingers: Pair[] = [];
  private aim: { centre: Pair; height: number } | null = null;
  private glideTo: number | null = null;
  private glideWait = 0;
  private dwell = 0;

  get scale() { return this.height / layout.viewHeight; }
  get slope() { return nearSlope + (farSlope - nearSlope) * smooth(9, 46, this.height); }
  get openness() { return this.slope / nearSlope; }
  get eye(): Place {
    const lift = layout.cameraHeight * Math.min(1, this.scale) * (1 - smooth(9, 30, this.height));
    return [this.centre[0], this.centre[1] + lift, this.height / 2 / this.slope];
  }
  get target(): Place { return [...this.centre, 0]; }

  direction([x, y]: Pair): Place {
    const ahead = unit(minus(this.target, this.eye)), right: Place = [1, 0, 0], up = cross(right, ahead);
    return unit(add(ahead, times(add(times(right, x), times(up, y)), this.slope)));
  }
  spot(glass: Pair, depth = 0): Pair {
    const way = this.direction(glass), { eye } = this, far = (depth - eye[2]) / Math.min(way[2], -0.001);
    return [eye[0] + way[0] * far, eye[1] + way[1] * far];
  }
  private share([x, y]: Pair): Pair { return [(x - this.centre[0]) / (this.height / 2) / this.aspect, (y - this.centre[1]) / (this.height / 2)]; }

  hold(glasses: Pair[]) {
    this.fingers = glasses; this.glideTo = null; this.aim = null;
    this.grip = glasses.length ? { place: this.spot(this.middle), spread: this.spread, height: this.height } : null;
    if (this.grip) { this.speed = [0, 0]; this.zoomSpeed = 0; }
  }
  drag(glasses: Pair[]) { this.fingers = glasses; }
  private get middle(): Pair {
    const count = Math.max(1, this.fingers.length), sum = this.fingers.reduce((total, [x, y]) => [total[0] + x, total[1] + y], [0, 0]);
    return [sum[0] / count, sum[1] / count];
  }
  private get spread() { return this.fingers.length > 1 ? Math.max(0.12, gap(this.fingers[0], this.fingers[1])) : 1; }
  stopGlide() { this.aim = null; this.glideTo = null; this.speed = [0, 0]; this.zoomSpeed = 0; }

  zoomAt(glass: Pair, by: number) {
    this.aim = null; this.glideTo = null; this.zoomSpeed = 0;
    const place = this.spot(glass);
    this.height = clamp(this.height * by, closest, this.tallest);
    const now = this.spot(glass);
    this.centre = [this.centre[0] + place[0] - now[0], this.centre[1] + place[1] - now[1]];
  }
  slide(x: number, y: number) {
    this.aim = null; this.glideTo = null;
    const { low, high } = this.limits, slack = 0.2;
    this.centre = [clamp(this.centre[0] + x * this.height / 2, low[0] - slack, high[0] + slack), clamp(this.centre[1] + y * this.height / 2, low[1] - slack, high[1] + slack)];
  }

  wrote(place: Pair) {
    this.dwell = 0;
    const along = this.share(place)[0];
    if (this.isCalm || Math.abs(along) <= 0.66 || this.height >= 14) return;
    this.glideTo = place[0] + Math.sign(along) * 0.16 * this.height * this.aspect;
    this.glideWait = 0.42;
  }

  follow(place: Pair, moved: Pair, dt: number) {
    if (dt <= 0) return;
    this.glideTo = null;
    const share = this.share(place);
    this.dwell = Math.max(Math.abs(share[0]), Math.abs(share[1])) > 0.84 ? this.dwell + dt : 0;
    for (const axis of [0, 1]) {
      const side = share[axis] < 0 ? -1 : 1, outward = moved[axis] / dt * side / this.scale;
      const drive = Math.max(smooth(0.4, 3.5, outward), smooth(0.12, 0.4, this.dwell));
      const want = side * smooth(0.62, 0.98, Math.abs(share[axis])) * drive * this.height * 0.62;
      this.speed[axis] += (want - this.speed[axis]) * toward(9, dt);
    }
  }

  show(low: Pair, high: Pair, most: number) {
    const margin = 1.2, height = clamp((high[0] - low[0] + margin * 2) / this.aspect, layout.viewHeight, Math.min(most, this.tallest));
    this.turn([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2], height);
  }
  showWall() { this.turn([0, 0], this.tallest); }
  showBoard() { this.turn([this.centre[0], 0], layout.viewHeight); }
  turnTo(place: Pair) {
    if (Math.max(...this.share(place).map(Math.abs)) < 0.8) return false;
    this.turn([place[0] + this.height * this.aspect * 0.25, this.centre[1]], this.height);
    return true;
  }
  private turn([x, y]: Pair, height: number) {
    const { low, high } = this.limitsAt(height);
    this.stopGlide();
    this.aim = { centre: [clamp(x, low[0], high[0]), clamp(y, low[1], high[1])], height };
    if (this.isCalm) { this.centre = this.aim.centre; this.height = height; this.aim = null; }
  }

  private get limits() { return this.limitsAt(this.height); }
  private limitsAt(height: number): { low: Pair; high: Pair } {
    const across = Math.max(0, layout.boardWidth / 2 + 0.75 - height * this.aspect / 2);
    const low = layout.ledgeTop - 1.45 + height / 2, high = layout.boardTop + 0.75 - height / 2, level = (low + high) / 2;
    return low < high ? { low: [-across, low], high: [across, high] } : { low: [-across, level], high: [across, level] };
  }
  private get tallest() { return Math.min(farthest, Math.max(layout.viewHeight, widest / this.aspect, wallHeight)); }

  update(dt: number) {
    if (dt <= 0) return;
    if (this.grip) this.obey(this.grip, dt); else this.coast(dt);
  }

  private obey(grip: NonNullable<ChalkView['grip']>, dt: number) {
    const [fromX, fromY] = this.centre, tall = this.height, wanted = grip.height * grip.spread / this.spread, { tallest } = this;
    if (this.fingers.length > 1) this.height = wanted > tallest ? tallest * (wanted / tallest) ** 0.25 : wanted < closest ? closest * (wanted / closest) ** 0.25 : wanted;
    const now = this.spot(this.middle);
    this.centre = [fromX + grip.place[0] - now[0], fromY + grip.place[1] - now[1]];
    const { low, high } = this.limits;
    for (const axis of [0, 1]) {
      const over = this.centre[axis] - clamp(this.centre[axis], low[axis], high[axis]);
      this.centre[axis] -= over * (1 - 1 / (1 + Math.abs(over) * 1.4 / this.height));
    }
    this.speed[0] += ((this.centre[0] - fromX) / dt - this.speed[0]) * toward(22, dt);
    this.speed[1] += ((this.centre[1] - fromY) / dt - this.speed[1]) * toward(22, dt);
    this.zoomSpeed += (Math.log(this.height / tall) / dt - this.zoomSpeed) * toward(22, dt);
  }

  private approach({ centre, height }: { centre: Pair; height: number }, dt: number) {
    const near = toward(4.2, dt);
    this.height *= (height / this.height) ** near;
    this.centre = [this.centre[0] + (centre[0] - this.centre[0]) * near, this.centre[1] + (centre[1] - this.centre[1]) * near];
    if (gap(centre, this.centre) < 0.004 * height && Math.abs(height / this.height - 1) < 0.003) this.aim = null;
  }

  private coast(dt: number) {
    if (this.aim) return this.approach(this.aim, dt);
    const within = clamp(this.height, closest, this.tallest);
    this.height *= Math.exp(this.zoomSpeed * dt);
    this.height += (within - this.height) * toward(9, dt);
    this.zoomSpeed *= Math.exp(-7 * dt);
    if (this.glideTo !== null && (this.glideWait -= dt) < 0) {
      const { low, high } = this.limits, left = clamp(this.glideTo, low[0], high[0]) - this.centre[0];
      this.speed[0] += (left * 3.4 - this.speed[0]) * toward(5, dt);
      if (Math.abs(left) < 0.01) this.glideTo = null;
    }
    const isFree = this.glideTo === null || this.glideWait > 0, { low, high } = this.limits;
    this.centre = [this.centre[0] + this.speed[0] * dt, this.centre[1] + this.speed[1] * dt];
    for (const axis of [0, 1]) {
      if (isFree) this.speed[axis] *= Math.exp(-4 * dt);
      const inside = clamp(this.centre[axis], low[axis], high[axis]);
      if (inside === this.centre[axis]) continue;
      this.centre[axis] += (inside - this.centre[axis]) * toward(10, dt);
      this.speed[axis] *= Math.exp(-14 * dt);
    }
  }
}
