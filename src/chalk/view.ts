import { clamp, gap, layout, nearestTurn, smooth, toward, type Pair, type Place } from './layout';
import { add, cross, minus, times, unit } from './vectors';

const underLedge = 1.32, nearSlope = layout.viewHeight / 2 / layout.distance, farSlope = 0.52, closest = 3.2, farthest = 54, wallHeight = 19, tallWallHeight = 23, widest = layout.boardWidth + 2.4, coasting = 2.2, drag = 4.5, fastestRoll = 15, partingTime = 0.12, easeIn = 0.28, slateLead = 0.3, decided = 0.05, upright = 1.4, pinched = 0.1;
const pageMargin = 0.25, shortestPage = 9.8, tallestPage = 14.4, pageTop = layout.boardTop - 0.1, roomFrom = 13, roomShare = 1.25, payRate = 22, settleRate = 10, fastestSettle = 2.4, handRests = 0.25, awayFrom = 0.02, pageGive = 0.12, boardGive = 0.7, wheelGive = 0.05, lineRun = 1.3, sameLine = 0.9;

interface Aim { across: number; height: number; roll: number; age: number; isClose?: boolean }
interface Grip { spread: number; height: number; middle: Pair; from: Pair; way: 'up' | 'free' | 'along' | null }
interface Bounds { across: Pair; roll: Pair }

const outside = (value: number, [low, high]: Pair) => value - clamp(value, low, high);
const keptIn = (value: number, [low, high]: Pair, out: number) => clamp(value, low + Math.min(0, out), high + Math.max(0, out));
function stretched(from: number, by: number, bounds: Pair, give: number) {
  const out = outside(from, bounds), pull = Math.abs(out) / give;
  if (pull >= 0.9) return out * by < 0 ? from + by : from;
  const wanted = from - out + out / (1 - pull) + by, past = outside(wanted, bounds);
  return wanted - past + past / (1 + Math.abs(past) / give);
}
function settled(value: number, bounds: Pair, most: number, dt: number) {
  const out = outside(value, bounds);
  return Math.abs(out) < 0.0005 ? value - out : value - clamp(out * toward(settleRate, dt), -most, most);
}

export class ChalkView {
  centre: Pair = [0, 0];
  roll = 0;
  height = layout.viewHeight;
  isCalm = false;
  isStill = false;
  private speed: Pair = [0, 0];
  private lineAt: Pair = [0, 100];
  private lineFrom = 0;
  private zoomSpeed = 0;
  private rollSpeed = 0;
  private parting: { speed: Pair; rollSpeed: number; left: number } | null = null;
  private grip: Grip | null = null;
  private fingers: Pair[] = [];
  private aim: Aim | null = null;
  private page: { low: Pair; high: Pair } | null = null;
  private away: { across: number; height: number; roll: number; isReturning: boolean } | null = null;
  private owed: { glass: Pair; zoom: number; pan: Pair } | null = null;
  private zoomedAbout: Pair = [0, 0];
  private missed: Pair = [0, 0];
  private handStays = 0;
  private shape = 0.46;
  private lineStart = 0;
  private hasDrifted = false;
  private glideTo: number | null = null;
  private glideWait = 0;
  isHurried = false;

  get goalRoll() { return this.aim?.roll ?? this.roll; }
  get isWide() { return this.goalHeight > this.farHeight; }
  get isFar() { return this.height > this.farHeight; }
  get isTurning() { return !!this.aim && !this.aim.isClose; }
  get isAway() { return !!this.away && Math.abs(this.centre[0] - this.away.across) > awayFrom; }
  private get goalHeight() { return this.aim?.height ?? this.height * Math.exp(this.owed?.zoom ?? 0); }
  private get homeHeight() { return this.page ? this.pageHeight(this.page.low, this.page.high) : layout.viewHeight; }
  private get farHeight() { return this.page ? Math.max(roomFrom, this.homeHeight * roomShare) : roomFrom; }

  get aspect() { return this.shape; }
  set aspect(aspect: number) {
    const before = this.homeHeight, isHome = !!this.page && !this.away && this.height === before;
    this.shape = aspect;
    if (this.aim?.height === before) this.aim.height = this.homeHeight;
    if (isHome) { this.height = this.homeHeight; this.centre = [this.centre[0], this.level]; }
  }

  get homeScale() { return this.height / this.homeHeight; }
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
  glassAt(height: number): number {
    let low = -1, high = 1;
    for (let step = 0; step < 20; step++) { const middle = (low + high) / 2; if (this.spot([0, middle])[1] < height) low = middle; else high = middle; }
    return low;
  }
  private share([x, y]: Pair): Pair { return [(x - this.centre[0]) / (this.height / 2) / this.aspect, (y - this.centre[1]) / (this.height / 2)]; }

  hold(glasses: Pair[], isReaching = false) {
    const isAlong = isReaching && !!this.page;
    if (isAlong && glasses.length) this.reachFrom();
    this.fingers = glasses; this.glideTo = null; this.aim = null; this.owed = null; this.missed = [0, 0]; this.handStays = 0;
    this.grip = glasses.length ? { spread: this.spread, height: this.height, middle: this.middle, from: this.middle, way: isAlong ? 'along' : this.page ? 'free' : null } : null;
    if (this.grip) { this.speed = [0, 0]; this.zoomSpeed = 0; this.rollSpeed = 0; }
  }
  private reachFrom() {
    const { across, height, roll } = this.away ?? this.aim ?? { across: this.centre[0], height: this.height, roll: this.roll };
    this.away = { across, height, roll, isReturning: false };
  }
  glideHome() {
    const { away } = this;
    if (!away || (away.isReturning && this.aim)) return;
    this.turn(away.across, away.height, away.roll);
    if (this.aim) this.away = { ...away, isReturning: true };
  }
  loosen(glasses: Pair[]) {
    const { parting, speed, rollSpeed } = this;
    this.hold(glasses);
    this.parting = glasses.length ? { speed, rollSpeed, left: partingTime } : null;
    if (parting && !glasses.length) { this.speed = parting.speed; this.rollSpeed = parting.rollSpeed; }
  }
  drag(glasses: Pair[]) { this.fingers = glasses; }
  private get middle(): Pair {
    const count = Math.max(1, this.fingers.length), sum = this.fingers.reduce((total, [x, y]) => [total[0] + x, total[1] + y], [0, 0]);
    return [sum[0] / count, sum[1] / count];
  }
  private get spread() { return this.fingers.length > 1 ? Math.max(0.12, gap(this.fingers[0], this.fingers[1])) : 1; }
  stopGlide() { this.aim = null; this.glideTo = null; this.owed = null; this.missed = [0, 0]; this.speed = [0, 0]; this.zoomSpeed = 0; this.rollSpeed = 0; this.handStays = handRests; }

  zoomAt(glass: Pair, by: number) {
    if (this.isStill || this.grip) return;
    const zoom = Math.log(clamp(this.goalHeight * by, closest, this.tallest) / this.height), pan = this.owed?.pan ?? [0, 0], { missed } = this;
    this.stopGlide();
    this.hasDrifted = false; this.missed = missed;
    this.owe({ glass, zoom, pan });
  }
  slide(x: number, y: number) {
    if (this.isStill || this.grip) return;
    const { glass, zoom, pan } = this.owed ?? { glass: this.zoomedAbout, zoom: 0, pan: [0, 0] };
    this.aim = null; this.glideTo = null;
    if (x) this.hasDrifted = false;
    this.missed = [0, 0];
    this.owe({ glass, zoom, pan: [pan[0] + x, pan[1] + y] });
  }
  private owe(owed: NonNullable<ChalkView['owed']>) {
    this.away = null; this.handStays = 0; this.owed = owed;
    if (this.isCalm) this.pay(1);
  }
  private pay(share: number) {
    if (!this.owed) return;
    const { glass, zoom, pan: [x, y] } = this.owed, isLast = Math.max(Math.abs(zoom), Math.abs(x), Math.abs(y)) < 0.0005, paid = isLast ? 1 : share;
    if (zoom) this.zoomTo(this.height * Math.exp(zoom * paid), glass);
    if (x || y) this.pan(x * paid * this.height / 2, y * paid * this.height / 2, wheelGive, wheelGive);
    if (paid === 1) this.missed = [0, 0];
    this.owed = paid === 1 ? null : { glass, zoom: zoom * (1 - paid), pan: [x * (1 - paid), y * (1 - paid)] };
  }
  private zoomTo(height: number, glass: Pair) {
    const before = this.boundsAt(this.height), across = outside(this.centre[0], before.across), up = outside(this.roll, before.roll), [x] = this.spot(glass), near = this.nearSpot(glass);
    const isNearing = height < this.height;
    this.height = height; this.zoomedAbout = glass;
    this.centre = [this.centre[0], this.level];
    const after = this.boundsAt(height), wanted: Pair = [this.centre[0] + x - this.spot(glass)[0] + this.missed[0], this.roll + near - this.nearSpot(glass) + this.missed[1]];
    this.centre[0] = keptIn(wanted[0], after.across, across);
    this.roll = keptIn(wanted[1], after.roll, up);
    this.missed = isNearing ? [wanted[0] - this.centre[0], wanted[1] - this.roll] : [0, 0];
  }
  private pan(across: number, up: number, giveAcross: number, giveUp: number) {
    const bounds = this.boundsAt(this.height), slack = this.isCalm ? 0.001 : this.height;
    this.centre = [stretched(this.centre[0], across, bounds.across, giveAcross * slack), this.level];
    this.roll = stretched(this.roll, up, bounds.roll, giveUp * slack);
  }
  private nearSpot([, y]: Pair) {
    const height = Math.min(this.height, this.homeHeight);
    return this.levelAt(height) + y * height / 2;
  }
  private boundsAt(height: number): Bounds {
    const edge = this.edgeAt(height);
    if (!this.page) return { across: [-edge, edge], roll: [-Infinity, Infinity] };
    const middle = this.pageMiddle, spare = Math.max(0, this.homeHeight - height) * this.aspect / 2, home = nearestTurn(0, this.roll);
    return {
      across: this.away ? [Math.min(-edge, middle - spare), Math.max(edge, middle + spare)] : [middle - spare, middle + spare],
      roll: [home, home + Math.max(0, pageTop - this.levelAt(height) - height / 2)],
    };
  }
  private get pageMiddle() { return this.page ? (this.page.low[0] + this.page.high[0]) / 2 : 0; }

  private headsOut(from: number, to: number, side: number) { return smooth(0.5, 1.2, (to - from) * side / this.scale); }

  private get isWritingOn() { return this.lineAt[0] - this.lineFrom > lineRun * this.scale; }
  private readOn(place: Pair, startedAt: number) {
    const { scale, lineAt } = this, step = (place[0] - lineAt[0]) / scale;
    if (Math.abs(place[1] - lineAt[1]) > sameLine * scale || step < -0.5 || step > 1.8) this.lineFrom = startedAt;
    this.lineAt = place;
  }

  wrote(place: Pair, startedAt: number) {
    this.readOn(place, startedAt);
    const along = this.share(place)[0];
    if (this.isCalm || this.page || Math.abs(along) <= 0.66 || this.height >= 14) return;
    if (this.headsOut(startedAt, place[0], Math.sign(along)) < 1 && !(along > 0 && this.isWritingOn)) return;
    this.glideTo = place[0] + Math.sign(along) * 0.16 * this.height * this.aspect;
    this.glideWait = 0.42; this.hasDrifted = true;
  }

  follow(place: Pair, moved: Pair, startedAt: number, dt: number) {
    if (dt <= 0) return;
    this.glideTo = null; this.handStays = handRests;
    if (this.page) return;
    const share = this.share(place);
    const [along] = share, side = along < 0 ? -1 : 1, outward = moved[0] / dt * side / this.scale;
    const drive = smooth(0.4, 3.5, outward);
    if (Math.abs(this.speed[0]) > 0.2) this.hasDrifted = true;
    this.speed[0] += (side * smooth(0.74, 0.98, Math.abs(along)) * drive * this.headsOut(startedAt, place[0], side) * this.height * 0.62 - this.speed[0]) * toward(9, dt);
  }

  show(low: Pair, high: Pair, most: number, behindSlate = false) {
    const margin = 1.2, height = clamp((high[0] - low[0] + margin * 2) / this.aspect, layout.viewHeight, Math.min(most, this.tallest));
    this.turn((low[0] + high[0]) / 2, height, this.rollFor(low[1], high[1], height), behindSlate ? -slateLead : 0);
  }
  private pageHeight(low: Pair, high: Pair) { return clamp((high[0] - low[0] + pageMargin * 2) / this.aspect, shortestPage, tallestPage); }
  openPage(low: Pair, high: Pair) { this.page = { low, high }; this.stopGlide(); this.away = null; this.arrive({ across: this.pageMiddle, height: this.homeHeight, roll: 0, age: 0 }); }
  get standing() { return { across: this.centre[0], height: this.height, roll: this.roll }; }
  stand(at: { across: number; height: number; roll: number }) { this.stopGlide(); this.away = null; this.arrive({ ...at, age: 0 }); }
  showWall(reach: number, isShort: boolean) { this.turn(0, clamp(reach * 2 / this.aspect, this.aspect < 1 || isShort ? tallWallHeight : wallHeight, this.tallest), this.roll); }
  stepBackTo(across: number, isShort: boolean) { this.turn(across, Math.min(this.aspect < 1 || isShort ? tallWallHeight : wallHeight, this.tallest), this.roll); }
  comeTo([x]: Pair) { this.turn(x, this.homeHeight, this.roll); }
  openAt(x: number, roll: number) { this.centre = [x, this.level]; this.roll = roll; }
  showBoard() { this.comeTo(this.centre); }

  rollBy(boards: number) { this.turn(this.centre[0], this.height, this.goalRoll + boards * (this.page ? Math.min(layout.section, this.height) : layout.section) * 0.7); }

  reveal(low: Pair, high: Pair) {
    const [left, right] = [low[0], high[0]].map(x => (x - this.centre[0]) / (this.height / 2) / this.aspect), roll = this.rollFor(low[1], high[1]), needed = this.rollFor(low[1], high[1], this.height, 1);
    if (Math.max(Math.abs(left), Math.abs(right)) < 0.8 && Math.abs(needed - this.roll) < 0.01) return false;
    this.turn(low[0] + this.height * this.aspect * 0.25, this.height, roll);
    return true;
  }

  sees(low: Pair, high: Pair, isWhole = false) {
    const [left, right] = [this.share(low)[0], this.share(high)[0]], middle = (low[1] + high[1]) / 2, shift = nearestTurn(middle, this.roll + 1) - middle - this.roll;
    const bottom = low[1] + shift, top = high[1] + shift, ceiling = Math.min(layout.boardTop - layout.roller, this.spot([0, 1])[1]);
    if (isWhole) return left > -1 && right < 1 && bottom > layout.ledgeTop - 0.1 && top < ceiling + 0.1;
    return left < 0.95 && right > -0.95 && bottom < ceiling && top > layout.ledgeTop;
  }

  framing(low: Pair, high: Pair, look: (top: number, bottom: number) => void) {
    const { centre, height, roll, aim } = this, tall = clamp((high[0] - low[0] + 2.4) / this.aspect, layout.viewHeight, this.tallest), edge = this.edgeAt(tall);
    this.arrive({ across: clamp((low[0] + high[0]) / 2, -edge, edge), height: tall, roll: this.rollFor(low[1], high[1], tall, 0), age: 0 });
    const middle = (low[1] + high[1]) / 2, shift = nearestTurn(middle, this.roll + 1) - middle - this.roll;
    look(this.glassAt(high[1] + shift), this.glassAt(low[1] + shift));
    Object.assign(this, { centre, height, roll, aim });
  }

  rollFor(low: number, high: number, height = this.height, ease = 0.4) {
    const floor = layout.ledgeTop + 0.6, ceiling = Math.min(layout.boardTop - layout.roller - 0.05, this.levelAt(height) + height / 2 - 0.4);
    const middle = nearestTurn((low + high) / 2, this.roll + (floor + ceiling) / 2), half = (high - low) / 2, slack = ((ceiling - floor) / 2 - half) * ease;
    const best = middle - (floor + ceiling) / 2;
    return slack > 0 ? clamp(this.roll, best - slack, best + slack) : best;
  }

  private turn(x: number, height: number, roll: number, age = 0) {
    if (this.isStill) return;
    this.stopGlide();
    this.hasDrifted = false; this.away = null;
    const bounds = this.boundsAt(height);
    this.aim = { across: clamp(x, ...bounds.across), height, roll: clamp(roll, ...bounds.roll), age };
    if (this.isCalm) this.arrive(this.aim);
  }
  private arrive({ across, height, roll }: Aim) {
    this.height = height; this.centre = [across, this.level]; this.roll = roll; this.aim = null;
  }

  private edgeAt(height: number) { return Math.max(0, layout.boardWidth / 2 + 0.75 - height * this.aspect / 2); }
  private get level() { return this.levelAt(this.height); }
  private levelAt(height: number) { return Math.min(layout.ledgeTop - underLedge * Math.min(1, height / layout.viewHeight) + height / 2, (layout.ledgeTop - underLedge + layout.boardTop + 0.75) / 2); }
  private get tallest() { return Math.min(farthest, Math.max(layout.viewHeight, widest / this.aspect, tallWallHeight)); }

  update(dt: number) {
    if (dt <= 0) return;
    if (this.parting && (this.parting.left -= dt) <= 0) this.parting = null;
    this.handStays = Math.max(0, this.handStays - dt);
    if (this.grip) this.obey(this.grip, dt); else this.coast(dt);
    if (!this.hasDrifted) this.lineStart = this.centre[0];
  }

  private wayOf({ way, spread, from }: Grip): Grip['way'] {
    if (way === 'along' || this.page) return way;
    const [across, up] = [this.middle[0] - from[0], this.middle[1] - from[1]];
    if (Math.abs(this.spread / spread - 1) > pinched) return 'free';
    return way ?? (Math.hypot(across, up) <= decided ? null : Math.abs(up) > upright * Math.abs(across) ? 'up' : 'free');
  }
  private pinchedHeight({ height, spread }: Grip) {
    const wanted = height * spread / this.spread, { tallest } = this;
    return wanted > tallest ? tallest * (wanted / tallest) ** 0.25 : wanted < closest ? closest * (wanted / closest) ** 0.25 : wanted;
  }
  private obey(grip: Grip, dt: number) {
    const [fromX] = this.centre, tall = this.height, fromRoll = this.roll, { middle } = this;
    grip.way = this.wayOf(grip);
    if (grip.way !== 'along' && (this.fingers.length > 1 || gap(middle, grip.from) > decided)) this.away = null;
    if (this.fingers.length > 1) this.zoomTo(this.pinchedHeight(grip), grip.middle);
    if (grip.way === 'free') this.hasDrifted = false;
    if (grip.way === 'up' || grip.way === null) this.centre[0] = fromX + (grip.way && this.hasDrifted ? (this.lineStart - fromX) * toward(7, dt) : 0);
    const held = this.spot(grip.middle), now = this.spot(middle), isAcross = grip.way === 'free' || grip.way === 'along';
    this.pan(isAcross ? held[0] - now[0] : 0, grip.way === 'along' ? 0 : held[1] - now[1], this.page ? pageGive : boardGive, pageGive);
    grip.middle = middle;
    this.speed[0] += ((this.centre[0] - fromX) / dt - this.speed[0]) * toward(22, dt);
    this.rollSpeed += (clamp((this.roll - fromRoll) / dt, -fastestRoll, fastestRoll) - this.rollSpeed) * toward(22, dt);
    this.zoomSpeed += (Math.log(this.height / tall) / dt - this.zoomSpeed) * toward(22, dt);
  }

  private approach(aim: Aim, dt: number) {
    aim.age += dt;
    if (aim.age <= 0) return;
    const near = toward(this.isHurried ? 11 : 4.6 * smooth(-0.04, easeIn, aim.age), dt), slack = this.isHurried ? 0.008 : 0.003;
    this.height *= (aim.height / this.height) ** near;
    this.centre = [this.centre[0] + (aim.across - this.centre[0]) * near, this.level];
    this.roll += (aim.roll - this.roll) * near;
    const left = Math.max(Math.abs(aim.across - this.centre[0]) / aim.height, Math.abs(aim.roll - this.roll) / aim.height, Math.abs(aim.height / this.height - 1));
    aim.isClose = left < slack;
    if (left > 0.0002) return;
    this.arrive(aim); this.away = null;
  }

  private coast(dt: number) {
    if (this.away?.isReturning && !this.aim && !this.handStays) this.glideHome();
    if (this.aim) return this.approach(this.aim, dt);
    this.pay(toward(payRate, dt));
    this.coastZoom(dt);
    this.roll += this.rollSpeed * dt;
    this.rollSpeed = Math.sign(this.rollSpeed) * Math.max(0, Math.abs(this.rollSpeed) * Math.exp(-coasting * dt) - drag * dt);
    if (this.glideTo !== null && (this.glideWait -= dt) < 0) {
      const left = clamp(this.glideTo, ...this.boundsAt(this.height).across) - this.centre[0];
      this.speed[0] += (left * 3.4 - this.speed[0]) * toward(5, dt);
      if (Math.abs(left) < 0.01) this.glideTo = null;
    }
    const isFree = this.glideTo === null || this.glideWait > 0;
    this.centre = [this.centre[0] + this.speed[0] * dt, this.level];
    if (isFree) this.speed[0] *= Math.exp(-4 * dt);
    if (!this.page || !this.handStays) this.settle(dt);
  }
  private coastZoom(dt: number) {
    const coasted = this.height * Math.exp(this.zoomSpeed * dt), height = coasted + (clamp(this.height, closest, this.tallest) - coasted) * toward(9, dt);
    this.zoomSpeed *= Math.exp(-7 * dt);
    if (Math.abs(height - this.height) > 0.00001) this.zoomTo(height, this.zoomedAbout);
  }
  private settle(dt: number) {
    const { across, roll } = this.boundsAt(this.height), most = fastestSettle * this.height * dt;
    if (outside(this.centre[0], across)) { this.centre[0] = settled(this.centre[0], across, most, dt); this.speed[0] *= Math.exp(-14 * dt); }
    if (outside(this.roll, roll)) { this.roll = settled(this.roll, roll, most, dt); this.rollSpeed *= Math.exp(-14 * dt); }
  }
}
