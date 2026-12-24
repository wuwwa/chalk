import { gap, layout, smooth, toward, type Four, type Pair, type Place } from './layout';
import { followRate } from './stick';
import type { Spot } from './tray';
import { add, after, around, blend, type Turn } from './vectors';

type Course = 'resting' | 'landing' | 'wiping' | 'carried' | 'waiting' | 'homing';
interface Pose { centre: Place; turn: number; stand: number; lean: number }

const landTime = 0.05, homeTime = 0.46, usualTurn = 1.32, fullAfter = 15, tilt = 0.32, corner: Pair = [0.44, 0.85], cornerWithin = 0.5, wholeBeyond = 1.1;

const restingAt = ({ x }: Spot): Pose => ({ centre: [x, layout.ledgeTop, layout.restDepth], turn: 0, stand: 0, lean: 0 });
const orientationOf = ({ turn, stand, lean }: Pose) => after(around([0, 0, 1], turn), after(around([0, 1, 0], -tilt * lean), around([1, 0, 0], -Math.PI / 2 * (1 - stand))));
function shadowOf({ stand, centre: [x, y, z], turn }: Pose): { place: Four; halves: Four } {
  const [wide, tall] = layout.eraserHalf, thick = layout.eraserThickness, low = z - tall * (1 - stand), deep = tall * (1 - stand) + thick * stand;
  return { place: [x, y + thick / 2 * (1 - stand), 0, turn], halves: [wide, thick / 2 * (1 - stand) + tall * stand, low, low + deep + tall * (1 - stand)] };
}
export interface SeenEraser { centre: Place; orientation: Turn; shadow: { place: Four; halves: Four }; load: number }
export function spareEraser(spot: Spot): SeenEraser {
  const pose = restingAt(spot);
  return { centre: pose.centre, orientation: orientationOf(pose), shadow: shadowOf(pose), load: 0.5 };
}

function moved(a: Pose, b: Pose, t: number, lift = 0): Pose {
  const centre = blend(a.centre, b.centre, t);
  centre[2] += lift * 4 * t * (1 - t);
  return { centre, turn: a.turn + (b.turn - a.turn) * t, stand: a.stand + (b.stand - a.stand) * t, lean: a.lean + (b.lean - a.lean) * t };
}

export class ChalkEraser {
  course: Course = 'resting';
  ready: Place | null = null;
  following = 0;
  load = 0.5;
  private pose: Pose;
  private from: Pose;
  private clock = 0;
  private heldTurn = usualTurn;
  private landed: Pair | null = null;
  private reach = 0;
  private side = 1;
  contact: Pair = [0, 0];

  constructor(public spot: Spot) { this.pose = this.from = this.rest; }

  private get rest() { return restingAt(this.spot); }
  private get onCorner() { return 1 - smooth(cornerWithin, wholeBeyond, this.reach); }
  get halves(): Pair { const [wide, tall] = layout.eraserHalf, { onCorner } = this; return [wide * (1 - (1 - corner[0]) * onCorner), tall * (1 - (1 - corner[1]) * onCorner)]; }
  get centre() { return this.pose.centre; }
  get turn() { return this.pose.turn; }
  get isFree() { return this.course === 'resting' || this.course === 'waiting' || this.course === 'homing'; }
  get orientation() { return orientationOf(this.pose); }
  get shadow() { return shadowOf(this.pose); }

  comeFrom(spot: Spot) { this.spot = spot; this.pose = this.rest; this.set('resting'); }
  laidDown(look: () => void) {
    const { pose } = this;
    this.pose = this.rest;
    look();
    this.pose = pose;
  }

  private set(course: Course) { this.course = course; this.from = this.pose; this.clock = 0; }
  fill(distance: number) { this.load += (1 - this.load) * (1 - Math.exp(-distance / fullAfter)); }
  beat() { const shed = this.load * 0.42; this.load -= shed; return shed / 0.42; }
  land(isWhole = false) {
    this.set('landing');
    this.landed = null; this.reach = isWhole ? wholeBeyond : 0; this.side = Math.sin(this.heldTurn) < 0 ? -1 : 1;
  }
  carry() { this.set('carried'); }
  release() { this.set('waiting'); }
  putAway() { if (this.course === 'waiting') this.set('homing'); }

  update(dt: number, target: Pair = [0, 0], shift: Pair = [0, 0]): boolean {
    this.clock += dt;
    const { turn } = this.pose, [wide, tall] = this.halves, travel = Math.hypot(...shift);
    const y = Math.max(target[1], layout.ledgeTop + Math.abs(Math.sin(turn)) * wide + Math.abs(Math.cos(turn)) * tall);
    if (this.course === 'wiping') { this.landed ??= target; this.reach = Math.max(this.reach, gap(target, this.landed)); }
    if (this.course === 'wiping' && travel > 0) {
      const astray = Math.atan2(shift[1], shift[0]) + Math.PI / 2 - this.heldTurn;
      this.heldTurn += (astray - Math.round(astray / Math.PI) * Math.PI) * (1 - Math.exp(-travel * 1.1));
    }
    const { onCorner } = this, away = (layout.eraserHalf[0] - wide) * this.side;
    this.contact = [target[0], y];
    const held: Pose = {
      centre: [target[0] + Math.cos(this.heldTurn) * away, y + Math.sin(this.heldTurn) * away, Math.sin(tilt * onCorner) * layout.eraserHalf[0]],
      turn: this.heldTurn, stand: 1, lean: onCorner * this.side,
    };
    switch (this.course) {
      case 'resting': this.pose = this.rest; return false;
      case 'landing': {
        const t = Math.min(1, this.clock / landTime);
        this.pose = moved(this.from, held, t, 0.1);
        if (t < 1) return false;
        this.course = 'wiping';
        return true;
      }
      case 'wiping': this.pose = held; return false;
      case 'carried': this.pose = moved(this.pose, { ...held, centre: [target[0], y, 0.4] }, toward(24, dt)); return false;
      case 'waiting':
        if (this.following && this.ready) { this.pose = moved(this.pose, { centre: this.ready, turn: this.heldTurn, stand: 1, lean: 0 }, toward(followRate(this.following), dt)); return false; }
        this.pose = this.clock < 0.4 ? moved(this.from, { centre: add(this.from.centre, [0.04, 0, 0.42]), turn: this.from.turn, stand: 0.92, lean: 0 }, smooth(0, 0.22, this.clock))
          : moved(this.pose, this.ready ? { centre: this.ready, turn: this.heldTurn, stand: 0.92, lean: 0 } : this.rest, toward(4.5 * smooth(0.4, 0.9, this.clock), dt));
        return false;
      case 'homing': {
        const t = Math.min(1, this.clock / homeTime), whole = 2 * Math.PI;
        this.pose = moved(this.from, { ...this.rest, turn: Math.round(this.from.turn / whole) * whole }, smooth(0, 1, t), 0.4);
        if (t < 1) return false;
        this.heldTurn = usualTurn; this.set('resting');
        return true;
      }
    }
  }
}
