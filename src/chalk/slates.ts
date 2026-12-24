import { brush } from './gl';
import { layout, nearestTurn, smooth, type Pair, type Place } from './layout';
import { sun, place } from './scene-shaders';
import { betweenLines, boundsOf, type Stroke } from './strokes';
import { around, blend, type Turn } from './vectors';

export const slate = { width: 2.45, height: 1.77, thick: 0.06, border: 0.1, printWidth: 512, printHeight: 358, columns: 4, rows: 4 };
const across = [2.55, -2.55, 5.2, -5.2, 7.85, -7.85, 10.5, -10.5], above = 7.95, below = -5.15;
const spots: readonly Pair[] = [...across.map((x): Pair => [x, above]), ...across.filter(x => x < 7).map((x): Pair => [x, below])];
export const slotCount = spots.length;
export const slotsInOrder = (count: number) => spots.map((_, slot) => slot).slice(0, count).sort((a, b) => spots[b][1] - spots[a][1] || spots[a][0] - spots[b][0]);
export interface Region { low: Pair; high: Pair }
export interface SlatePose { slot: number; place: Place; grow: number; turn: Turn; cover: number }

const face: Pair = [slate.width - slate.border * 2, slate.height - slate.border * 2];
const pageWide = 11.9, pageMiddle: Pair = [0, 1.36], mostLines = 5.4, flush = 0.01, flightTime = 0.85, meltTime = 0.35, formTime = 0.24;
const depth = layout.wallDepth + slate.thick;

function restOf(slot: number): SlatePose {
  const tilt = (slot * 37 % 11 / 10 - 0.5) * 0.05;
  return { slot, place: [...spots[slot], depth], grow: 1, cover: 1, turn: around([0, 0, 1], tilt) };
}

export function inRoom({ low, high }: Region, roll: number): Region {
  const middle = (low[1] + high[1]) / 2, shift = nearestTurn(middle, roll + 1) - middle - roll;
  return { low: [low[0], low[1] + shift], high: [high[0], high[1] + shift] };
}

export function regionOfPage(): Region {
  const [x, y] = pageMiddle, tall = pageWide * face[1] / face[0];
  return { low: [x - pageWide / 2, y - tall / 2], high: [x + pageWide / 2, y + tall / 2] };
}

export function regionOf(strokes: readonly Stroke[]): Region {
  const margin = 0.25, [low, high] = boundsOf(strokes), top = high[1] + margin, written = high[0] - low[0] + margin * 2;
  const most = Math.max(mostLines, written * face[1] / face[0]), isWhole = top - low[1] + margin <= most;
  const bottom = isWhole ? low[1] - margin : betweenLines(strokes, top - most, top - most * 0.7);
  const wide = Math.max(2.2, written, (top - bottom) * face[0] / face[1]), tall = wide * face[1] / face[0], x = (low[0] + high[0]) / 2, y = (top + bottom) / 2;
  return { low: [x - wide / 2, y - tall / 2], high: [x + wide / 2, y + tall / 2] };
}

const blendTurn = ([, , z, w]: Turn, share: number): Turn => around([0, 0, 1], 2 * Math.atan2(z, w) * share);

class Flight {
  private melted: number | null = null;
  private clock: number;
  isHeld = false;
  constructor(private readonly slot: number, private readonly region: Region, readonly isGoingUp: boolean, isCalm: boolean) { this.clock = isCalm ? flightTime : isGoingUp ? -formTime : 0; }
  update(dt: number) { this.clock = this.isHeld ? Math.min(0, this.clock + dt) : this.clock + dt; if (this.melted !== null) this.melted += dt; }
  melt() { this.melted ??= 0; }
  get isGone() { return this.melted !== null && this.melted >= meltTime; }
  get isForming() { return this.clock < 0; }
  get isOver() { return this.clock >= flightTime; }
  get pose(): SlatePose {
    const { low, high } = this.region, rest = restOf(this.slot), share = smooth(0, flightTime, this.clock), t = this.isGoingUp ? share : 1 - share;
    const grow = (high[0] - low[0]) / face[0], place = blend([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, flush - slate.thick * grow], rest.place, t);
    place[2] += 1.6 * 4 * t * (1 - t);
    return { slot: this.slot, place, grow: grow + (1 - grow) * t, turn: blendTurn(rest.turn, t), cover: smooth(-formTime, 0, this.clock) * (1 - smooth(0, meltTime, this.melted ?? 0)) };
  }
}

export class SlateWall {
  isCalm = false;
  pace = 1;
  private spare: number | null = null;
  private readonly hung = new Set<number>();
  private readonly flights = new Map<number, Flight>();

  hang(slot: number) { this.hung.add(slot); }
  leaveRoom(slot: number) { this.spare = slot; }
  takeAway(slot: number) { this.hung.delete(slot); this.flights.delete(slot); }
  rise(slot: number, region: Region) { this.hung.add(slot); this.flights.set(slot, new Flight(slot, region, true, this.isCalm)); }
  form(slot: number, region: Region) { this.rise(slot, region); this.flights.get(slot)!.isHeld = !this.isCalm; }
  letGo(slot: number) { const flight = this.flights.get(slot); if (flight) flight.isHeld = false; }
  fall(slot: number, region: Region) { this.flights.set(slot, new Flight(slot, region, false, this.isCalm)); }
  melt(slot: number) { this.flights.get(slot)?.melt(); }
  acrossOf(slot: number) { return spots[slot][0]; }
  isUp(slot: number) { return this.hung.has(slot); }
  isForming(slot: number) { return !!this.flights.get(slot)?.isForming; }
  isFlying(slot: number) { const flight = this.flights.get(slot); return !!flight && !flight.isOver; }

  update(dt: number) {
    for (const [slot, flight] of this.flights) { flight.update(dt * this.pace); if (flight.isOver && flight.isGoingUp) this.flights.delete(slot); else if (flight.isGone) this.takeAway(slot); }
  }

  get reach() { return [...this.hung, ...this.spare === null ? [] : [this.spare]].reduce((reach, slot) => Math.max(reach, Math.abs(spots[slot][0])), 0) + slate.width / 2 + 0.5; }

  get poses() { return [...this.hung].map(slot => this.flights.get(slot)?.pose ?? restOf(slot)); }

  slotAt(eye: Place, way: Place): number | null {
    const far = (depth - eye[2]) / Math.min(way[2], -0.001), x = eye[0] + way[0] * far, y = eye[1] + way[1] * far;
    const slot = [...this.hung].find(each => {
      const { place: [sx, sy] } = restOf(each);
      return Math.abs(x - sx) < slate.width / 2 + 0.12 && Math.abs(y - sy) < slate.height / 2 + 0.12;
    });
    return slot === undefined || this.flights.has(slot) ? null : slot;
  }
}

const decimal = (value: number) => value.toFixed(4);
export const slateBrush = brush(`${sun}\nuniform sampler2D prints;`, `${place}
float light = ck_sun(p, time) * smoothstep(-6.5, -6.2, p.y + p.x * 0.17), calm = ck_evenness(p);
vec3 glow = ck_glow(p);
vec2 size = vec2(${decimal(slate.width)}, ${decimal(slate.height)}), inside = skinPlace * size, rim = min(inside, size - inside);
float edge = min(rim.x, rim.y), front = smoothstep(0.8, 0.95, n.z);
bool isUpright = rim.x < rim.y;
vec2 with = isUpright ? inside : inside.yx;
float grain = ck_noise(vec2(with.x * 34.0, with.y * 2.0) + tint.x) * 0.6 + ck_noise(vec2(with.x * 95.0, with.y * 6.0)) * 0.4;
vec3 wood = mix(vec3(0.19, 0.095, 0.042), vec3(0.36, 0.205, 0.10), grain);
vec3 lit = wood * (ck_shade * (1.0 + 0.5 * n.y) + glow * light);
float soft = fwidth(edge), stoneward = smoothstep(${decimal(slate.border)} - soft, ${decimal(slate.border)} + soft, edge) * step(0.5, front);
if (stoneward > 0.0) {
    vec2 face = (inside - ${decimal(slate.border)}) / (size - 2.0 * ${decimal(slate.border)});
    vec2 cell = vec2(mod(tint.x, ${decimal(slate.columns)}), floor(tint.x / ${decimal(slate.columns)}));
    vec2 grid = vec2(${decimal(slate.columns)}, ${decimal(slate.rows)}), hem = 1.5 / vec2(${decimal(slate.printWidth)}, ${decimal(slate.printHeight)});
    vec4 chalk = texture(prints, (cell + clamp(face, hem, 1.0 - hem)) / grid);
    float cover = saturate(chalk.a * 1.25);
    vec3 stone = mix(vec3(0.050, 0.054, 0.040), vec3(0.0475, 0.0540, 0.0465), calm) * (0.8 + 0.4 * ck_noise(inside * 3.0 + tint.x));
    vec3 powder = chalk.rgb / max(chalk.a, 0.001);
    vec3 written = mix(stone * (ck_shade + glow * light * (1.0 - 0.45 * calm)), powder * (ck_shade * 3.2 + glow * light * 0.85), cover);
    written *= 0.6 + 0.4 * smoothstep(0.0, 0.07, edge - ${decimal(slate.border)});
    lit = mix(lit, written, stoneward);
}
painted = vec4(ck_finish(lit, lens), 1.0) * tint.w;`);

export const shadowBrush = brush(sun, `${place}
vec2 size = vec2(${decimal(slate.width)}, ${decimal(slate.height)}) * 0.5, off = abs(skinPlace) * (size + 0.45) - size;
float outside = length(max(off, 0.0)) + min(max(off.x, off.y), 0.0);
float hidden = tint.x > 0.5 ? step(abs(p.x), ${decimal(layout.boardWidth / 2)}) * step(${decimal(layout.ledgeTop)}, p.y) * step(p.y, ${decimal(layout.boardTop)}) : 1.0;
painted = vec4(vec3(0.0), hidden * tint.w * 0.42 / (1.0 + 1.1 * tint.y) * smoothstep(0.42, -0.10 - 0.5 * tint.y, outside));`);
