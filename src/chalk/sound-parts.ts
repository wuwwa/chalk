export const unit = Math.random;
export const signed = () => Math.random() * 2 - 1;
export const between = (low: number, high: number) => low + (high - low) * Math.random();
const faded = (seconds: number, rate: number) => Math.exp(-6.9 / (seconds * rate));

export class Mode {
  private a1 = 0; private a2 = 0; private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(private readonly rate: number, frequency: number, decay: number) { this.tune(frequency, decay); }
  tune(frequency: number, decay: number) {
    const radius = faded(decay, this.rate);
    this.a1 = 2 * radius * Math.cos(2 * Math.PI * frequency / this.rate); this.a2 = -radius * radius;
  }
  run(input: number) {
    const output = 0.5 * (input - this.x2) + this.a1 * this.y1 + this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = input; this.y2 = this.y1; this.y1 = output;
    return output;
  }
}

export class Band {
  low = 0;
  private lows = 0; private bands = 0; private g = 0; private norm = 0;
  private readonly damping: number;
  constructor(private readonly rate: number, frequency: number, q: number) { this.damping = 1 / q; this.tune(frequency); }
  tune(frequency: number) {
    this.g = Math.tan(Math.PI * Math.min(Math.max(frequency, 20), 16000) / this.rate);
    this.norm = 1 / (1 + this.g * (this.g + this.damping));
  }
  run(input: number) {
    const v1 = (this.bands + this.g * (input - this.lows)) * this.norm, v2 = this.lows + this.g * v1;
    this.bands = 2 * v1 - this.bands; this.lows = 2 * v2 - this.lows; this.low = v2;
    return v1 * this.damping;
  }
}

export class Wander {
  private value = 1; private goal = 1; private left = 0;
  constructor(private readonly rate: number) {}
  run(changes: number, low: number, high: number) {
    this.left -= changes / this.rate;
    if (this.left <= 0) { this.left += between(0.4, 1.6); this.goal = between(low, high); }
    this.value += (this.goal - this.value) * Math.min(1, 5 * changes / this.rate);
    return this.value;
  }
}

export interface Ping { pitch: number; level: number; decay: number; delay?: number; bend?: number }
export interface Puff { centre: number; level: number; decay: number; q?: number; delay?: number; attack?: number; drop?: number }
const usualAttack = 0.0006, inaudible = 2e-5;

class Sounding {
  private phase = 0; private rise = 0; private wait: number; private bend: number; private level: number;
  private readonly step: number; private readonly bendFade: number; private readonly fade: number; private readonly climb: number;
  constructor(rate: number, { pitch, level, decay, delay = 0, bend = 0 }: Ping) {
    this.wait = Math.floor(delay * rate); this.step = 2 * Math.PI * pitch / rate; this.bend = bend; this.bendFade = Math.exp(-1 / (0.02 * rate));
    this.level = level; this.fade = faded(decay, rate); this.climb = 1 / Math.max(1, usualAttack * rate);
  }
  get isOn() { return this.level >= inaudible; }
  run() {
    if (this.wait > 0) { this.wait--; return 0; }
    this.phase += this.step * (1 + this.bend); this.bend *= this.bendFade;
    if (this.rise < 1) this.rise = Math.min(1, this.rise + this.climb); else this.level *= this.fade;
    return Math.sin(this.phase) * this.level * this.rise;
  }
}

class Blowing {
  private rise = 0; private wait: number; private centre: number; private level: number;
  private readonly band: Band; private readonly goal: number; private readonly fade: number; private readonly climb: number;
  constructor(rate: number, { centre, level, decay, q = 1, delay = 0, attack = usualAttack, drop = 0 }: Puff) {
    this.wait = Math.floor(delay * rate); this.band = new Band(rate, centre, q); this.centre = centre; this.goal = centre * (1 - drop);
    this.level = level; this.fade = faded(decay, rate); this.climb = 1 / Math.max(1, attack * rate);
  }
  get isOn() { return this.level >= inaudible; }
  run() {
    if (this.wait > 0) { this.wait--; return 0; }
    if (this.goal !== this.centre) { this.centre += (this.goal - this.centre) * 0.0004; this.band.tune(this.centre); }
    if (this.rise < 1) this.rise = Math.min(1, this.rise + this.climb); else this.level *= this.fade;
    return this.band.run(signed()) * this.level * this.rise;
  }
}

export class Events {
  private pings: Sounding[] = [];
  private puffs: Blowing[] = [];
  constructor(private readonly rate: number) {}
  ping(ping: Ping) { if (this.pings.push(new Sounding(this.rate, ping)) > 48) this.pings.shift(); }
  puff(puff: Puff) { if (this.puffs.push(new Blowing(this.rate, puff)) > 20) this.puffs.shift(); }
  run() {
    let sum = 0;
    for (const ping of this.pings) sum += ping.run();
    for (const puff of this.puffs) sum += puff.run();
    return sum;
  }
  tidy() {
    if (this.pings.some(ping => !ping.isOn)) this.pings = this.pings.filter(ping => ping.isOn);
    if (this.puffs.some(puff => !puff.isOn)) this.puffs = this.puffs.filter(puff => puff.isOn);
  }
}

const roomLength = 8192, mask = roomLength - 1, loops = [1493, 1789, 2137, 2473];
const echoes = [[433, 0.62], [811, 0.5], [1327, 0.4], [1879, 0.31]] as const;

export class Room {
  private readonly past = new Float64Array(roomLength);
  private readonly lines = loops.map(() => new Float64Array(roomLength));
  private readonly damped = new Float64Array(4);
  private readonly keep: number[];
  private readonly warmth: Band; private readonly floor: Band;
  private place = 0;
  constructor(rate: number, tail: number) {
    this.keep = loops.map(loop => 10 ** (-3 * loop / rate / tail));
    this.warmth = new Band(rate, 2600, 0.6); this.floor = new Band(rate, 260, 0.6);
  }
  run(dry: number) {
    const { place, damped, keep, lines } = this;
    this.warmth.run(dry);
    const muffled = this.warmth.low;
    this.floor.run(muffled);
    this.past[place] = muffled - this.floor.low;
    let early = 0, late = 0;
    for (const [delay, level] of echoes) early += this.past[(place - delay) & mask] * level;
    for (let index = 0; index < 4; index++) {
      damped[index] += (lines[index][(place - loops[index]) & mask] - damped[index]) * 0.42;
      late += damped[index] * keep[index];
    }
    for (let index = 0; index < 4; index++) lines[index][place] = damped[index] * keep[index] - late * 0.5 + early * 0.25;
    this.place = (place + 1) & mask;
    return early * 0.7 + late;
  }
}
