import { Chance, layout, type Pair, type Place } from './layout';

export interface Grain { place: Place; speed: Place; size: number; age: number; life: number; drag: number; tint: Place; isChunk: boolean; isDown: boolean }
export interface Puff { place: Place; speed: Place; size: number; growth: number; age: number; life: number; density: number; tint: Place; seed: number }
type NewGrain = Pick<Grain, 'place' | 'speed' | 'size' | 'life' | 'drag' | 'tint'> & { isChunk?: boolean };
type NewPuff = Omit<Puff, 'age' | 'seed'>;

export type Airborne = Pick<ChalkDust, 'grains' | 'puffs' | 'motes' | 'settled'>;

export const grainLimit = 2600, puffLimit = 150, moteCount = 46;
const mostGrains = 620, mostPuffs = 11, fastestFling = 14;
const gravity = 8.5, heardSize = 0.013, heardEvery = 0.035, felted: Place = [0.86, 0.85, 0.8], full = 2 * Math.PI;
const shaded = (tint: Place, by: number): Place => [tint[0] * by, tint[1] * by, tint[2] * by];

export class ChalkDust {
  grains: Grain[] = [];
  puffs: Puff[] = [];
  motes: Grain[] = [];
  settled = 0.12;
  landings: number[] = [];
  isCalm = false;
  private readonly random = new Chance(4711);
  private owed = 0;
  private owedPuff = 0;
  private nextSeed = 0;
  private sinceHeard = 1;

  constructor() {
    const { random } = this;
    this.motes = Array.from({ length: moteCount }, () => ({
      place: [random.range(-2.4, 2.4), random.range(-3, 4.2), random.range(0.2, 2.4)], speed: [0, 0, 0],
      size: random.range(0.005, 0.012), age: random.range(0, 60), life: 1, drag: 0, tint: [0.95, 0.9, 0.8], isChunk: false, isDown: false,
    }));
  }

  cleared(): Airborne { return { grains: [], puffs: [], motes: this.motes, settled: this.settled }; }

  private grain(grain: NewGrain) {
    if (this.grains.length < grainLimit) this.grains.push({ isChunk: false, ...grain, age: 0, isDown: false });
  }
  private puff(puff: NewPuff) {
    if (this.puffs.length >= puffLimit) this.puffs.shift();
    this.nextSeed = (this.nextSeed + 1) % 40;
    this.puffs.push({ ...puff, tint: puff.tint.map((part, axis) => part + ([0.86, 0.85, 0.81][axis] - part) * 0.45) as Place, age: 0, seed: this.nextSeed });
  }
  private sprays(count: number, narrow: number, wide: number, weak: number, strong: number) {
    const { random } = this;
    return Array.from({ length: count }, () => ({ angle: random.range(0, full), width: random.range(narrow, wide), force: random.range(weak, strong) }));
  }

  strike([x, y]: Pair, power: number, tint: Place) {
    const { random } = this, sprays = this.sprays(7, 0.12, 0.7, 0.35, 1.15);
    for (let index = 0; index < Math.floor(14 + 520 * power * power); index++) {
      const spray = sprays[index % sprays.length], isLoose = random.next() < 0.45;
      const angle = isLoose ? random.range(0, full) : spray.angle + (random.next() + random.next() - 1) * spray.width;
      const burst = random.next() ** (isLoose ? 3.2 : 1.9), pace = (0.5 + 23 * burst * (isLoose ? 0.6 : spray.force)) * (0.4 + 0.6 * power);
      const outX = Math.cos(angle), outY = Math.sin(angle) * 0.86 - 0.12, out = random.range(0, 0.11), coarse = random.next() ** 4;
      this.grain({
        place: [x + outX * out, y + outY * out, random.range(0.02, 0.1)], speed: [outX * pace, outY * pace + 0.4, random.range(0.2, 3.2) * (0.4 + 0.6 * power)],
        size: (0.005 + 0.008 * random.next() + 0.013 * coarse) * (1.15 - 0.4 * burst), life: random.range(0.3, 1.4), drag: random.range(4, 14) * (1 - 0.6 * coarse), tint: shaded(tint, random.range(0.62, 1.08)),
      });
    }
    for (let index = 0; index < Math.floor(1 + 17 * power * power); index++) {
      const angle = random.range(0, full), pace = random.range(0.3, 4.2) * power;
      this.puff({ place: [x, y, random.range(0.05, 0.25)], speed: [Math.cos(angle) * pace, Math.sin(angle) * pace, random.range(0.2, 0.9)], size: random.range(0.12, 0.24), growth: random.range(0.35, 0.75), life: random.range(1, 2.6), density: random.range(0.18, 0.40) * power, tint });
    }
  }

  scrape(start: Pair, end: Pair, press: number, dt: number, grit: number, tint: Place) {
    const { random } = this, wayX = end[0] - start[0], wayY = end[1] - start[1], far = Math.hypot(wayX, wayY), heavy = press * press;
    if (far <= 0 || dt <= 0) return;
    const calm = Math.min(1, fastestFling * dt / far), paceX = wayX / dt * calm, paceY = wayY / dt * calm;
    for (this.owed += Math.min(far * (12 + 330 * heavy), mostGrains * dt) * grit; this.owed >= 1; this.owed--) {
      const share = random.next(), flung = random.range(0, 0.16);
      this.grain({
        place: [start[0] + wayX * share + random.range(-0.07, 0.07), start[1] + wayY * share + random.range(-0.07, 0.05), random.range(0.01, 0.07)],
        speed: [paceX * flung + random.range(-0.9, 0.7), paceY * flung + random.range(-0.8, 0.7), random.range(0.02, 0.8)],
        size: random.range(0.0045, 0.0125) * (0.85 + 1.5 * heavy * random.next()), life: random.range(0.5, 1.5), drag: random.range(1.6, 4.5), tint: shaded(tint, random.range(0.8, 1.05)),
      });
    }
    for (this.owedPuff += Math.min(far * (0.4 + 7 * heavy), mostPuffs * dt) * grit; this.owedPuff >= 1; this.owedPuff--) {
      this.puff({ place: [...end, 0.08], speed: [paceX * 0.05 + random.range(-0.2, 0.2), paceY * 0.05 - random.range(0.1, 0.35), random.range(0.1, 0.35)], size: random.range(0.08, 0.16), growth: random.range(0.16, 0.34), life: random.range(0.9, 2), density: random.range(0.07, 0.16) * (0.7 + 1.5 * heavy), tint });
    }
  }

  boom([x, y]: Pair, tint: Place) {
    const { random } = this, sprays = this.sprays(9, 0.15, 0.9, 0.3, 1.2);
    for (let index = 0; index < 1200; index++) {
      const spray = sprays[index % sprays.length], isLoose = random.next() < 0.5;
      const angle = isLoose ? random.range(0, full) : spray.angle + (random.next() + random.next() - 1) * spray.width;
      const burst = random.next() ** (isLoose ? 3 : 1.7), coarse = random.next() ** 4, pace = 0.6 + (isLoose ? 17 : 30 * spray.force) * burst;
      const wayX = Math.cos(angle), wayY = Math.sin(angle) + 0.14, out = random.range(0, 0.35) * random.next();
      this.grain({ place: [x + wayX * out, y + wayY * out, random.range(0.03, 0.4)], speed: [wayX * pace, wayY * pace, random.range(0.4, 7)], size: 0.005 + 0.009 * random.next() + 0.024 * coarse, life: random.range(0.5, 2.6), drag: random.range(3, 13) * (1 - 0.65 * coarse), tint: shaded(tint, random.range(0.6, 1.08)) });
    }
    for (let index = 0; index < 18; index++) {
      const angle = random.range(0.1, Math.PI - 0.1), pace = random.range(1.5, 6);
      this.grain({ place: [x, y, 0.12], speed: [Math.cos(angle) * pace, Math.sin(angle) * pace, random.range(0.5, 2.4)], size: random.range(0.022, 0.052), life: 3.4, drag: 0.35, tint: shaded(tint, random.range(0.85, 1.05)), isChunk: true });
    }
    for (let index = 0; index < 56; index++) {
      const angle = random.range(0, full), pace = random.range(0.6, index < 20 ? 13 : 5);
      this.puff({ place: [x, y, random.range(0.05, 0.6)], speed: [Math.cos(angle) * pace, Math.sin(angle) * pace + 0.5, random.range(0.4, 3)], size: random.range(0.16, 0.40), growth: random.range(0.5, 1.1), life: random.range(1.6, 4.6), density: random.range(0.16, 0.42), tint });
    }
  }

  bloom([x, y]: Pair, tint: Place) {
    const { random } = this;
    for (let index = 0; index < 30; index++) {
      const angle = (index + random.range(-0.4, 0.4)) / 30 * full, pace = random.range(2.6, 4.6), wayX = Math.cos(angle), wayY = Math.sin(angle);
      this.puff({ place: [x + wayX * 0.12, y + wayY * 0.12, random.range(0.05, 0.3)], speed: [wayX * pace, wayY * pace, random.range(0.2, 1)], size: random.range(0.14, 0.26), growth: random.range(0.4, 0.8), life: random.range(1.4, 2.8), density: random.range(0.12, 0.26), tint });
    }
  }

  grind([x, y]: Pair, press: number, dt: number, grit: number, tint: Place) {
    const { random } = this;
    for (this.owed += press * press * 260 * dt * grit; this.owed >= 1; this.owed--) {
      const angle = random.range(0, full), pace = random.range(0.2, 2.2), outX = Math.cos(angle) * pace, outY = Math.sin(angle) * pace;
      this.grain({ place: [x + outX * 0.04, y + outY * 0.04, random.range(0.02, 0.08)], speed: [outX, outY, random.range(0.1, 1.4)], size: random.range(0.005, 0.020), life: random.range(0.6, 1.8), drag: random.range(1, 4), tint: shaded(tint, random.range(0.8, 1.05)) });
    }
    for (this.owedPuff += press * press * 9 * dt * grit; this.owedPuff >= 1; this.owedPuff--) {
      this.puff({ place: [x, y, 0.1], speed: [random.range(-0.6, 0.6), random.range(-0.5, 0.3), random.range(0.1, 0.5)], size: random.range(0.08, 0.18), growth: random.range(0.2, 0.45), life: random.range(1, 2.4), density: random.range(0.10, 0.24), tint });
    }
  }

  crumble([x, y]: Pair, tint: Place) {
    const { random } = this;
    this.grain({ place: [x, y, 0.1], speed: [random.range(-0.9, 0.5), random.range(0, 0.8), random.range(0.6, 1.2)], size: random.range(0.026, 0.040), life: 3.2, drag: 0.4, tint, isChunk: true });
    for (let index = 0; index < 12; index++) {
      this.grain({ place: [x, y, 0.08], speed: [random.range(-1.6, 1.2), random.range(-0.6, 1.6), random.range(0.2, 1.3)], size: random.range(0.007, 0.018), life: random.range(0.6, 1.6), drag: random.range(1, 3), tint });
    }
  }

  wipe([x, y]: Pair, facing: number, [movedX, movedY]: Pair, dt: number) {
    const { random } = this, far = Math.hypot(movedX, movedY), c = Math.cos(facing), s = Math.sin(facing);
    if (far <= 0 || dt <= 0) return;
    for (this.owed += far * 5; this.owed >= 1; this.owed--) {
      const along = random.range(-0.5, 0.5);
      this.grain({ place: [x + c * along, y + s * along, 0.05], speed: [random.range(-0.5, 0.5), random.range(-1, 0.1), random.range(0.05, 0.5)], size: random.range(0.004, 0.009), life: random.range(0.6, 1.4), drag: random.range(3, 6), tint: felted });
    }
    for (this.owedPuff += far * 0.8; this.owedPuff >= 1; this.owedPuff--) {
      const along = random.range(-0.5, 0.5);
      this.puff({ place: [x + c * along, y + s * along, 0.15], speed: [movedX / dt * 0.08, movedY / dt * 0.08 - 0.15, random.range(0.1, 0.4)], size: random.range(0.14, 0.26), growth: random.range(0.2, 0.4), life: random.range(1, 2.2), density: random.range(0.05, 0.12), tint: felted });
    }
  }

  beat([x, y]: Pair, facing: number, amount: number) {
    const { random } = this, c = Math.cos(facing), s = Math.sin(facing);
    const out = (along: number, across: number): Pair => [c * along - s * across, s * along + c * across];
    for (let index = 0; index < Math.floor(2 + 50 * amount); index++) {
      const [outX, outY] = out(random.range(-1, 1) * 0.55, random.range(-1, 1) * 0.3), push = random.range(2.5, 11) * (0.4 + amount);
      this.puff({ place: [x + outX, y + outY, random.range(0.1, 0.5)], speed: [outX * push, outY * push + 0.2, random.range(0.5, 2.2)], size: random.range(0.18, 0.42), growth: random.range(0.35, 0.8), life: random.range(1.8, 4.2), density: random.range(0.24, 0.55) * (0.25 + amount), tint: felted });
    }
    for (let index = 0; index < Math.floor(420 * amount); index++) {
      const [outX, outY] = out(random.range(-0.55, 0.55), random.range(-0.25, 0.25));
      this.grain({ place: [x + outX, y + outY, random.range(0.05, 0.3)], speed: [outX * random.range(0, 5), outY * random.range(0, 5) - 0.4, random.range(0.2, 2)], size: random.range(0.004, 0.012), life: random.range(0.7, 2.2), drag: random.range(3, 8), tint: felted });
    }
  }

  update(dt: number, time: number, aroundX: number) {
    this.landings.length = 0;
    this.sinceHeard += dt;
    for (const grain of this.grains) this.fall(grain, dt);
    this.grains = this.grains.filter(grain => grain.age < grain.life);
    const slowed = Math.exp(-2.6 * dt);
    for (const puff of this.puffs) {
      puff.age += dt;
      puff.speed[0] = puff.speed[0] * slowed + 0.05 * dt; puff.speed[1] = puff.speed[1] * slowed - 0.10 * dt; puff.speed[2] = puff.speed[2] * slowed + 0.03 * dt;
      for (const axis of [0, 1, 2]) puff.place[axis] += puff.speed[axis] * dt;
      puff.size += puff.growth * dt * Math.exp(-puff.age * 0.8);
    }
    this.puffs = this.puffs.filter(puff => puff.age < puff.life);
    if (!this.isCalm) for (const { place, age } of this.motes) {
      place[0] += 0.05 * Math.sin(time * 0.31 + age) * dt;
      place[1] += (-0.035 + 0.05 * Math.sin(time * 0.23 + age * 2)) * dt;
      place[2] += 0.04 * Math.cos(time * 0.27 + age) * dt;
      if (place[1] < -3.2) place[1] = 4.3;
      const astray = place[0] - aroundX;
      if (Math.abs(astray) > 3) place[0] -= Math.sign(astray) * 6 * Math.ceil((Math.abs(astray) - 3) / 6);
    }
  }

  private fall(grain: Grain, dt: number) {
    grain.age += dt;
    if (grain.isDown) return;
    const { place, speed } = grain, slowed = Math.exp(-grain.drag * dt);
    speed[0] *= slowed; speed[1] = speed[1] * slowed - gravity * dt; speed[2] *= slowed;
    place[0] += speed[0] * dt; place[1] += speed[1] * dt; place[2] += speed[2] * dt;
    if (place[2] < grain.size) { place[2] = grain.size; speed[2] = Math.abs(speed[2]) * 0.3; }
    const floor = layout.ledgeTop + grain.size * 0.8;
    if (place[1] >= floor || speed[1] >= 0 || place[2] >= layout.ledgeDepth || place[1] <= floor - 0.35) return;
    const hit = -speed[1];
    place[1] = floor;
    this.settled = Math.min(1, this.settled + (grain.isChunk ? 0.004 : 0.00012));
    this.listen(grain, hit);
    speed[0] *= 0.5; speed[1] = hit * 0.26; speed[2] *= 0.5;
    if (hit < 1.2) { grain.isDown = true; grain.life = grain.age + (grain.isChunk ? 9 : 1.6); }
  }

  private listen(grain: Grain, hit: number) {
    if (grain.isChunk) { if (hit > 0.8) this.landings.push(Math.min(1, hit / 6)); }
    else if (grain.size > heardSize && hit > 1.4 && this.sinceHeard > heardEvery) {
      this.sinceHeard = 0;
      this.landings.push(Math.min(0.3, hit * grain.size * 3.5));
    }
  }
}
