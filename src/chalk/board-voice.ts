import { quiet, type Cue, type Rub } from './sound-messages';
import { Band, between, Events, Mode, Room, signed, unit, Wander } from './sound-parts';

interface Body { frequency: number; decay: number; chalk: number; silk: number; felt: number }
interface Knock { wait: number; step: number; phase: number; level: number; stick: number }
interface Chip { step: number; phase: number; board: number; stick: number }

const body = (frequency: number, decay: number, chalk: number, silk: number, felt: number): Body => ({ frequency, decay, chalk, silk, felt });
const boardBodies = [
  body(268, 0.036, 0.54, 1.10, 0.40), body(331, 0.034, -0.60, -1.12, -0.44), body(402, 0.031, 0.62, 1.10, 0.48), body(497, 0.028, -0.64, -1.00, -0.52),
  body(588, 0.025, 0.62, 0.84, 0.54), body(713, 0.022, -0.60, -0.62, -0.50), body(842, 0.019, 0.60, 0.48, 0.44), body(1018, 0.016, -0.58, -0.38, -0.38),
  body(1236, 0.013, 0.54, 0.28, 0.28), body(1490, 0.011, -0.48, -0.32, -0.18),
];
const stickBodies = [
  body(1420, 0.0062, 0.50, 0.75, 0.40), body(2000, 0.0054, -0.85, 0.42, 0.18), body(2900, 0.0042, 0.95, 0.14, 0.06),
  body(4000, 0.0032, -0.80, -0.05, 0), body(5520, 0.0024, 0.55, 0, 0),
];
const master = 0.262, roomShare = 0.085, ceiling = 1.02, retuneEvery = 256, longestTail = 2.5;
export const catchDelay = 0.020;

export class BoardVoice {
  private goal: Rub = quiet;
  private readonly now: Rub = { ...quiet };
  private readonly events: Events;
  private readonly room: Room;
  private readonly boardModes: Mode[];
  private readonly stickModes: Mode[];
  private readonly tip: Band; private readonly scrape: Band; private readonly powder: Band;
  private readonly patch: Wander; private readonly flutter: Wander; private readonly scuff: Wander; private readonly grip: Wander; private readonly nap: Wander;
  private readonly stickTilt = stickBodies.map(() => 1);
  private readonly boardReach = boardBodies.map(() => 1);
  private readonly knocks = Array.from({ length: 12 }, (): Knock => ({ wait: 0, step: 0, phase: 1, level: 0, stick: 0 }));
  private readonly chips = Array.from({ length: 40 }, (): Chip => ({ step: 0, phase: 1, board: 0, stick: 0 }));
  private nextKnock = 0; private nextChip = 0;
  private stickRise = 1; private untilRetune = 0; private facet = 0.5; private dip = 0; private trail = 0; private rain = 0;
  private untilSlip = 1; private gap = 1; private burst = 0; private untilGrain = 1; private grit = 0; private soft = 0;
  private untilChirp = 34; private chirp = 0; private chirpStep = 0; private chirpPhase = 0; private chirpPitch = 1700;
  private awake = 0;
  private toBoard = 0; private toStick = 0;

  constructor(private readonly rate: number) {
    this.events = new Events(rate); this.room = new Room(rate, 0.42);
    this.boardModes = boardBodies.map(each => new Mode(rate, each.frequency, each.decay));
    this.stickModes = stickBodies.map(each => new Mode(rate, each.frequency, each.decay));
    this.tip = new Band(rate, 3100, 0.55); this.scrape = new Band(rate, 3000, 0.62); this.powder = new Band(rate, 5600, 0.7);
    [this.patch, this.flutter, this.scuff, this.grip, this.nap] = Array.from({ length: 5 }, () => new Wander(rate));
  }

  rub(rub: Rub) { this.goal = { ...rub, weight: Math.min(Math.max(rub.weight, 0), 1.6), press: Math.min(Math.max(rub.press, 0), 1) }; }

  fill(samples: Float32Array) {
    const { goal, now, rate } = this;
    if (goal.weight > 0) this.awake = Math.max(this.awake, Math.floor(rate * 1.2));
    if (this.awake <= 0) { samples.fill(0); return; }
    const quick = 1 - Math.exp(-1 / (0.012 * rate)), swell = 1 - Math.exp(-1 / ((goal.weight > now.weight ? 0.005 : 0.013) * rate));
    now.across = goal.across; now.up = goal.up;
    for (let index = 0; index < samples.length; index++) {
      if (this.awake <= 0) { samples[index] = 0; continue; }
      this.awake--;
      now.weight += (goal.weight - now.weight) * swell;
      now.speed += (goal.speed - now.speed) * quick; now.press += (goal.press - now.press) * quick;
      now.side += (goal.side - now.side) * quick; now.felt += (goal.felt - now.felt) * quick; now.silk += (goal.silk - now.silk) * quick;
      now.push += (goal.push - now.push) * quick; now.settled += (goal.settled - now.settled) * quick;
      now.coat += (goal.coat - now.coat) * quick; now.film += (goal.film - now.film) * quick;
      if (this.untilRetune-- <= 0) this.retune();
      samples[index] = this.step();
    }
    this.events.tidy();
  }

  hear({ moment, strength, pitch, silk }: Cue) {
    this.awake = Math.floor(this.rate * longestTail);
    switch (moment) {
      case 'landed': return this.land(strength, pitch, silk);
      case 'lifted': return this.lift(strength, silk);
      case 'skipped': return this.skip(strength);
      case 'caught': return this.snag(strength, silk);
      case 'snapped': return this.snap();
      case 'bloomed': return this.bloom();
      case 'crumbBroke': return this.crumbBreaks();
      case 'crumbFell': return this.crumbFalls(strength);
      case 'feltLanded': return this.feltLands(strength);
      case 'feltLifted': return this.feltLifts();
      case 'pickedUp': return this.tick(strength, 0.5);
      case 'stickHome': return this.stickHome(strength);
      case 'eraserHome': return this.eraserHome(strength);
      case 'settled': return this.tick(strength, 0.7);
      case 'turned': return this.turn(strength, silk);
      case 'crossed': return this.cross(strength, silk);
      case 'dotted': return this.dot(strength, silk);
      case 'jointPassed': return this.jointPasses(strength);
      case 'rollStopped': return this.rollStops(strength);
      case 'brokeAway': return this.snag(1.5 * strength, silk);
    }
  }

  private retune() {
    this.untilRetune = retuneEvery - 1;
    const { speed, push, press, coat, film, side, across, up } = this.now;
    const rise = this.stickRise * this.grip.run((3 + 0.8 * speed) * retuneEvery, 0.93, 1.07) * (1 + 0.05 * push + 0.05 * press);
    stickBodies.forEach(({ frequency, decay }, index) => this.stickModes[index].tune(frequency * rise, decay * (1 - 0.35 * coat)));
    boardBodies.forEach(({ frequency }, index) => {
      const wave = Math.sqrt(frequency / 268);
      this.boardReach[index] = 0.45 + 0.85 * Math.abs(Math.cos(across * 0.9 * wave + index * 1.7) * Math.cos(up * 1.1 * wave + index * 0.9));
    });
    this.scrape.tune(Math.min(9000, (1050 + 300 * speed) * (0.72 + 0.56 * this.facet) * (1 - 0.55 * coat) * (1 - 0.25 * film) * (1 - 0.30 * side) * (0.85 + 0.3 * press)));
  }

  private step() {
    const { silk, felt, weight } = this.now;
    this.toBoard = this.toStick = 0;
    if (weight > 1e-4) this.rubbing();
    for (const knock of this.knocks) {
      if (knock.phase >= 1) continue;
      if (knock.wait > 0) { knock.wait--; continue; }
      knock.phase = Math.min(1, knock.phase + knock.step);
      const push = knock.level * Math.sin(Math.PI * knock.phase);
      this.toBoard += push; this.toStick += push * knock.stick;
    }
    for (const chip of this.chips) {
      if (chip.phase >= 1) continue;
      chip.phase = Math.min(1, chip.phase + chip.step);
      const push = 4 * chip.phase * (1 - chip.phase);
      this.toBoard += push * chip.board; this.toStick += push * chip.stick;
    }
    if (this.rain > 0.004) this.shedding();
    if (this.grit > 1e-4) { this.toStick += signed() * this.grit * (unit() < 0.3 ? 1.6 : 0.5); this.grit *= 0.9982; }
    let sum = this.events.run() + this.powderFalling();
    for (let index = 0; index < boardBodies.length; index++) sum += this.boardModes[index].run(this.toBoard * this.share(boardBodies[index]) * this.boardReach[index]);
    for (let index = 0; index < stickBodies.length; index++) sum += this.stickModes[index].run(this.toStick * this.share(stickBodies[index]) * this.stickTilt[index]);
    sum += this.tip.run(this.toStick) * (0.9 * (1 - silk) + 0.42 * silk) * (1 - 0.75 * felt);
    const whole = master * (1 - 0.26 * silk * (1 - felt) - 0.15 * felt) * (sum + roomShare * this.room.run(sum));
    return ceiling * Math.tanh(whole / ceiling);
  }

  private share({ chalk, silk, felt }: Body) {
    const { now } = this;
    return (chalk * (1 - now.silk) + silk * now.silk) * (1 - now.felt) + felt * now.felt;
  }

  private powderFalling() {
    const { weight, speed, silk, felt } = this.now, raised = weight * Math.min(1, speed / 14) * (1 - silk) * (1 - felt);
    this.trail += (raised - this.trail) * (raised > this.trail ? 0.0005 : 0.0009);
    if (this.trail <= 1e-4) return 0;
    return this.powder.run(signed() * 0.30 + (unit() < 0.012 ? signed() * 5 : 0)) * this.trail * 0.30;
  }

  private rubbing() {
    const { speed, weight, press, side, felt, silk, settled, coat, film } = this.now, hurry = Math.min(1, speed / 34), calm = 1 - 0.10 * settled;
    const toothy = this.patch.run(2 + speed * 1.1, 1 - 0.55 * calm, 1 + 0.30 * calm) * this.flutter.run(14 + speed * 7, 1 - 0.72 * calm, 1 + 0.55 * calm);
    const gritty = (1 - 0.86 * silk) * (1 - felt);
    this.dip *= 0.99905;
    const kick = this.slip(hurry), fallen = this.grain(hurry) * gritty, noise = signed();
    const band = this.scrape.run(noise * (0.09 + 0.62 * this.burst + 0.34 * hurry + 0.10 * side));
    const rough = (band * 0.9 + this.scrape.low * 0.30) * toothy * gritty * (1 - 0.30 * coat);
    this.soft += (noise - this.soft) * (0.12 + 0.10 * hurry);
    const hush = this.soft * this.scuff.run(9 + speed, 0.75, 1.15), cream = hush * silk * (1 - felt) * 0.58 * (0.12 + 0.88 * toothy);
    const drag = felt > 0.01 ? this.nap.run(1.5 + 1.2 * speed, 0, 1.5) : 0, cloth = hush * felt * 0.90 * drag * drag * (0.35 + 0.65 * toothy);
    const bite = kick * (0.55 + 0.75 * press) * (1 - 0.5 * hurry) * (1 - 0.45 * side) * (1 - 0.65 * coat) * (1 - 0.40 * film);
    const lean = weight * (1 + 0.6 * press * (1 - hurry) * gritty) * (1 - 0.9 * this.dip);
    if (kick > 0) this.chip(bite * lean, between(0.05, 0.16) + 0.26 * Math.min(1, kick / 2.4) + 0.30 * coat, (gritty + 0.30 * silk * (1 - felt)) * 0.95, gritty * 4.8);
    if (fallen !== 0) this.chip(fallen * lean, 0.03 + 0.14 * Math.abs(fallen), 0.12, 1.9);
    this.toBoard += (rough * 0.070 * (1 + 0.35 * settled + 0.25 * coat) * (1 + 1.4 * side) + (cream + 1.25 * cloth) * 0.09) * lean;
    this.toStick += (rough * 0.44 + cream * 0.75 + cloth * 0.35 + this.squeak() * gritty) * lean;
  }

  private chip(level: number, milliseconds: number, board: number, stick: number) {
    this.nextChip = (this.nextChip + 1) % this.chips.length;
    const frames = Math.max(2, milliseconds * 0.001 * this.rate), push = level / Math.sqrt(frames), chip = this.chips[this.nextChip];
    chip.step = 1 / frames; chip.phase = 0; chip.board = push * board * 0.26; chip.stick = push * stick * 0.21;
  }

  private slip(hurry: number) {
    const { press, push, coat, speed } = this.now;
    this.burst *= 0.976 - 0.012 * hurry;
    this.untilSlip -= speed / this.rate / ((0.036 + 0.050 * press) * (1 + 0.45 * push) * (0.75 + 0.5 * this.facet) * (1 - 0.35 * coat));
    if (this.untilSlip > 0) return 0;
    const force = this.gap ** 0.9 * between(0.3, 1.4) * (1 + 0.35 * push);
    this.gap = Math.min(3.3, 0.12 - 0.95 * Math.log(Math.max(1e-6, unit())));
    this.untilSlip = Math.max(0, this.untilSlip + this.gap);
    this.burst += force * 0.7;
    return force;
  }

  private grain(hurry: number) {
    const { speed, side, coat } = this.now;
    this.untilGrain -= (40 + 75 * speed) * (1 + 0.8 * side) * (1 - 0.4 * coat) / this.rate;
    if (this.untilGrain > 0) return 0;
    this.untilGrain = Math.max(0, this.untilGrain + between(0.2, 1.8));
    const push = (0.16 + 3.2 * unit() ** 6) * (1 - 0.35 * hurry);
    return unit() < 0.5 ? -push : push;
  }

  private squeak() {
    const { speed, press } = this.now;
    this.untilChirp -= speed / this.rate;
    if (this.untilChirp <= 0) {
      this.untilChirp = between(45, 150);
      if (press > 0.34 && speed > 3 && speed < 26) { this.chirp = 1; this.chirpStep = 1 / (between(0.022, 0.05) * this.rate); this.chirpPitch = between(1350, 1900); }
    }
    if (this.chirp <= 0) return 0;
    this.chirp -= this.chirpStep;
    this.chirpPhase += 2 * Math.PI * this.chirpPitch * (0.93 + 0.07 * this.chirp + 0.02 * signed()) / this.rate;
    return 0.05 * Math.sin(Math.PI * Math.max(0, this.chirp)) * Math.sin(this.chirpPhase);
  }

  private shedding() {
    this.rain *= 0.99990;
    if (unit() >= this.rain * 260 / this.rate) return;
    const size = unit();
    this.chip(between(0.25, 0.8) * (0.4 + size) * Math.min(1, 0.5 + this.rain * 0.4), 0.04 + 0.22 * size, 0.12 + 0.3 * size, 1.1);
  }

  private hit(level: number, contact: number, stick: number, after = 0) {
    this.nextKnock = (this.nextKnock + 1) % this.knocks.length;
    const frames = Math.max(3, contact * this.rate);
    this.knocks[this.nextKnock] = { wait: Math.floor(after * this.rate), step: 1 / frames, phase: 0, level: level * 9 / frames, stick };
  }

  private tiltStick(share: number) { this.stickTilt.forEach((_, index) => { this.stickTilt[index] = between(1 - share, 1 + share); }); }

  private land(power: number, length: number, silk: number) {
    const { now, goal } = this, isSilky = silk > 0.5;
    this.stickRise = Math.min(Math.max(length, 0.3), 1.3) ** -0.42 * between(0.95, 1.05);
    this.facet = unit(); this.tiltStick(0.38); this.untilRetune = 0;
    now.silk = silk; now.felt = 0; now.coat = goal.coat; now.film = goal.film; this.dip = 0;
    const contact = (isSilky ? 0.0011 : 0.00050) * between(0.75, 1.5) * (1.25 - 0.45 * power) * (1 + 0.5 * now.coat);
    const level = (0.07 + 0.25 * power) * (1 - 0.25 * now.coat), graze = isSilky ? 0 : between(0, 0.005);
    this.hit(level * 0.16, 0.0003, 1.6);
    this.hit(level, contact, (1.5 - 1.0 * silk) * between(0.7, 1.3), graze);
    this.bounce(level, contact, graze);
    this.events.puff({ centre: between(470, 680), level: 0.40 * level, decay: 0.05 + 0.03 * power, q: 1.1, delay: graze });
    if (isSilky) return;
    this.grit += (0.08 + 0.32 * power) * between(0.6, 1.4);
    this.rain += 0.10 + 0.45 * power * power;
  }

  private bounce(level: number, contact: number, start: number) {
    const bounces = unit() < 0.25 ? 0 : unit() < 0.7 ? 1 : 2;
    for (let bounce = 0, left = level, wait = start; bounce < bounces; bounce++) {
      left *= between(0.2, 0.5); wait += between(0.006, 0.017);
      this.hit(left, contact * between(0.7, 1.1), between(0.8, 1.5), wait);
    }
  }

  private lift(force: number, silk: number) {
    this.hit((0.032 + 0.055 * force) * between(0.6, 1.3), between(0.0003, 0.0007), 1.1 - 0.7 * silk);
    if (silk < 0.5) { this.grit += 0.03 + 0.06 * force; this.rain += 0.05 * unit(); }
  }

  private dot(force: number, silk: number) {
    this.hit(0.055 + 0.05 * force, 0.0007, 0.7 - 0.4 * silk);
    this.hit(0.03 * force, 0.0004, 1.2 - 0.9 * silk, between(0.010, 0.018));
    if (silk < 0.5) { this.grit += 0.16 * force; this.rain += 0.12; }
  }

  private turn(force: number, silk: number) {
    this.dip = 1; this.facet += (unit() - this.facet) * 0.6; this.tiltStick(0.38 * (1 - 0.6 * silk));
    this.hit((0.03 + 0.08 * force) * (1 - 0.6 * silk), between(0.0004, 0.0009), 1 - 0.6 * silk, catchDelay);
    if (silk < 0.5) this.grit += 0.05 * force;
  }

  private cross(force: number, silk: number) {
    const level = (0.03 + 0.05 * force) * (1 - 0.5 * silk);
    this.hit(level, 0.0010, 0.45); this.hit(level * 0.55, 0.0006, 0.8, between(0.008, 0.014));
  }

  private skip(force: number) {
    this.hit((0.12 + 0.12 * force) * between(0.7, 1.2), between(0.0004, 0.0007), 1.15);
    this.grit += 0.09; this.tiltStick(0.3);
  }

  private snag(force: number, silk: number) {
    this.hit((0.012 + 0.055 * force) * (1 - 0.6 * silk), between(0.0004, 0.0009), 0.8 - 0.5 * silk);
    if (silk < 0.5) this.grit += 0.05 * force;
  }

  private snap() {
    this.hit(0.34, 0.00022, 1.8); this.hit(0.22, 0.0003, 1.5, 0.0045);
    for (let beat = 0; beat < 4; beat++) this.hit(0.30 - 0.05 * beat, 0.0014, 0.15, 0.002 + 0.007 * beat);
    this.events.puff({ centre: 3000, level: 0.60, decay: 0.020, q: 0.8 });
    this.whump(0.8);
    this.grit += 0.4; this.rain += 2.2;
  }

  private bloom() {
    for (let beat = 0; beat < 4; beat++) this.hit(0.32 - 0.05 * beat, 0.0017, 0.2, 0.008 * beat);
    this.whump(1);
    this.events.puff({ centre: 900, level: 0.30, decay: 0.40, q: 0.6, attack: 0.03, drop: 0.45 });
  }

  private whump(level: number) {
    this.events.puff({ centre: 380, level: 0.9 * level, decay: 0.17, q: 0.9 });
    this.events.puff({ centre: 720, level: 0.5 * level, decay: 0.13, q: 0.8, attack: 0.002, drop: 0.3 });
    this.events.ping({ pitch: 214, level: 0.24 * level, decay: 0.17, bend: 0.3 });
    this.events.ping({ pitch: 391, level: 0.26 * level, decay: 0.15, bend: 0.22 });
    this.events.ping({ pitch: 587, level: 0.16 * level, decay: 0.11, bend: 0.15 });
  }

  private crumbBreaks() {
    const pitch = between(2300, 3300);
    this.events.puff({ centre: pitch, level: 0.34, decay: 0.008, q: 1.8 });
    this.events.ping({ pitch: pitch * 0.8, level: 0.06, decay: 0.010 });
    this.hit(0.045, 0.0004, 1.3);
  }

  private crumbFalls(force: number) {
    const size = between(0.7, 1.35), level = 0.045 + 0.19 * force;
    this.events.puff({ centre: 2500 / size, level, decay: 0.007, q: 2 });
    this.events.ping({ pitch: 1180 / size, level: level * 0.34, decay: 0.020 });
    if (unit() < 0.6) this.events.puff({ centre: 2900 / size, level: level * 0.4, decay: 0.005, q: 2, delay: between(0.035, 0.075) });
  }

  private feltLands(force: number) {
    this.now.felt = 1;
    this.hit(0.10 + 0.12 * force, 0.0026, 0);
    this.events.puff({ centre: 380 - 80 * force, level: 0.30 + 0.30 * force, decay: 0.07 + 0.04 * force, q: 0.9, attack: 0.002 });
    this.events.puff({ centre: 1300, level: 0.05 + 0.06 * force, decay: 0.16, q: 0.6, attack: 0.012, drop: 0.4 });
  }

  private feltLifts() {
    this.events.puff({ centre: 620, level: 0.16, decay: 0.05, attack: 0.012, drop: -0.3 });
    this.events.puff({ centre: 2100, level: 0.05, decay: 0.20, q: 0.6, delay: 0.03, attack: 0.03, drop: 0.3 });
    this.rain += 0.25;
  }

  private stickHome(force: number) {
    this.tick(1.2 * force, 1);
    let after = between(0.055, 0.08), left = 0.62 * force;
    for (let roll = Math.floor(between(4, 7)); roll > 0; roll--) {
      this.events.puff({ centre: between(1900, 2700), level: 0.40 * left, decay: 0.006, q: 1.6, delay: after });
      this.events.ping({ pitch: between(1350, 1800), level: 0.13 * left, decay: 0.018, delay: after });
      after += between(0.045, 0.085); left *= between(0.55, 0.8);
    }
  }

  private tick(force: number, wood: number) {
    const pitch = between(1500, 1900);
    this.events.puff({ centre: pitch * 1.5, level: 0.5 * force, decay: 0.006, q: 1.6 });
    this.events.ping({ pitch, level: 0.20 * force, decay: 0.022 });
    this.events.ping({ pitch: 560, level: 0.22 * force * wood, decay: 0.045 });
    this.events.puff({ centre: pitch * 1.4, level: 0.22 * force, decay: 0.005, q: 1.6, delay: between(0.028, 0.05) });
  }

  private jointPasses(force: number) {
    for (const [beat, delay] of [[1, 0], [0.7, between(0.045, 0.07)]] as const) {
      const level = force * beat;
      this.events.puff({ centre: between(300, 360), level: 0.55 * level, decay: 0.035, q: 1.2, delay, attack: 0.001 });
      this.events.ping({ pitch: between(205, 235), level: 0.34 * level, decay: 0.075, delay });
      this.events.ping({ pitch: between(610, 680), level: 0.10 * level, decay: 0.03, delay });
    }
  }

  private rollStops(force: number) {
    this.events.puff({ centre: 260, level: 0.5 * force, decay: 0.05, q: 1, attack: 0.003 });
    this.events.ping({ pitch: 168, level: 0.26 * force, decay: 0.08 });
  }

  private eraserHome(force: number) {
    this.events.puff({ centre: 430, level: 0.7 * force, decay: 0.06, q: 1.1, attack: 0.001 });
    this.events.ping({ pitch: 390, level: 0.3 * force, decay: 0.07 });
    this.events.ping({ pitch: 910, level: 0.10 * force, decay: 0.03 });
    this.events.puff({ centre: 520, level: 0.28 * force, decay: 0.04, q: 1.1, delay: between(0.08, 0.12), attack: 0.001 });
    this.events.puff({ centre: 1700, level: 0.08 * force, decay: 0.22, q: 0.6, delay: 0.02, attack: 0.03, drop: 0.3 });
    this.rain += 0.12;
  }
}
