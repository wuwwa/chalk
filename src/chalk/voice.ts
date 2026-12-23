import type { HapticSignal } from '../haptics';
import { clamp, gap, smooth, toward, type Pair } from './layout';
import { awayFromHand, lean, straightened } from './line';
import { quiet, type Moment, type Rub } from './sound-messages';
import type { Speaker } from '../speaker';
import type { Dab, Ground } from './trace';

const callEvery = 0.25, edgeGap = 0.065, crossingEvery = 0.3, usualLength = 0.72, dotLength = 0.2, cornerEvery = 0.12, restBefore = 0.10;
const varied = (value: number, by: number) => value * (1 - by + 2 * by * Math.random());
const spacing = (speed: number) => speed / (12 + 12 * smooth(2, 32, speed)) + 0.03;

class Tooth {
  private left = 0.2;
  private gap = 1;
  landed() { this.gap = this.roll(); this.left = spacing(0) * this.gap; }
  cross(distance: number, speed: number): number | null {
    if (distance <= 0) return null;
    this.left -= distance;
    if (this.left > 0) return null;
    const strength = Math.min(1, this.gap / 2.1) * (0.7 + 0.3 * Math.random());
    this.gap = this.roll(); this.left = spacing(speed) * this.gap;
    return strength;
  }
  private roll() { const chance = Math.random(); return 0.35 + 0.55 * chance + 1.3 * chance ** 4; }
}

export class ChalkVoice {
  private readonly tooth = new Tooth();
  private rub: Rub = quiet;
  private next: Rub = { ...quiet, press: 0.42 };
  private sinceTap = 1;
  private tapGap = 0.08;
  private travelled = 0;
  private sinceCall = 0;
  private stillFor = 0;
  private stroke = 0;
  private straight = 0;
  private heading: Pair = [0, 0];
  private isOnChalk = false;
  private isLeaning = false;
  private sinceCrossing = 1;
  private sinceTurn = 1;

  constructor(private readonly speaker: Speaker, private readonly haptic?: HapticSignal) {}

  private say(moment: Moment, strength: number, pitch = 1, silk = 0) { this.speaker.send({ cue: { moment, strength, pitch, silk } }); }
  private allowsTooth(next: number) {
    if (this.sinceTap < this.tapGap) return false;
    this.sinceTap = 0; this.tapGap = next;
    return true;
  }
  private allowsEdge() {
    if (this.sinceTap < edgeGap) return false;
    this.sinceTap = 0;
    return true;
  }

  strike(power: number, silk: number, length: number, place: Pair, ground: Ground) {
    const hit = Math.min(1, varied(power, 0.16));
    this.haptic?.('contact', silk ? 0.25 + 0.75 * hit : hit);
    Object.assign(this.next, { across: place[0], up: place[1], coat: ground.coat, film: ground.film });
    this.speaker.send({ rub: { ...this.next, speed: 0, weight: 0 } });
    this.say('landed', hit, length / usualLength, silk);
    this.tooth.landed();
    this.sinceTap = this.stroke = this.straight = 0; this.heading = [0, 0]; this.stillFor = this.sinceTurn = 1;
    this.isOnChalk = ground.coat > 0.3; this.sinceCrossing = crossingEvery - 0.1;
  }

  lifted(silk: number) {
    if (this.stroke >= dotLength) return this.say('lifted', Math.min(1, 0.25 + this.rub.speed / 30), 1, silk);
    this.say('dotted', 0.5 + 0.5 * this.next.press, 1, silk);
    if (this.allowsEdge()) this.haptic?.('release', 0.2);
  }

  bloomed() { this.haptic?.('pop', 1); this.say('bloomed', 1); }
  boomed() { this.haptic?.('snap', 1); this.say('snapped', 1); }
  feltLanded(load: number) { this.haptic?.('contact', 0.3 + 0.4 * load); this.say('feltLanded', load); }
  feltLifted() { this.say('feltLifted', 1); }
  pickedUp() { this.haptic?.('selection', 0.35); this.say('pickedUp', 0.42); }
  putBack(isChalk: boolean) { this.say(isChalk ? 'stickHome' : 'eraserHome', isChalk ? 0.34 : 0.4); }
  crumbLanded(strength: number) { this.say('crumbFell', strength); }
  toolSettled() { this.say('settled', 0.14); }
  jointPassed(pace: number) { const strength = 0.35 + 0.65 * smooth(1, 22, pace); this.say('jointPassed', strength); this.haptic?.('contact', strength); }
  rollStopped() { this.say('rollStopped', 0.5); this.haptic?.('selection', 0.3); }
  skipped() { this.say('skipped', this.next.press); if (this.allowsTooth(0.07)) this.haptic?.('detent', 0.85); }
  crumbled() { this.say('crumbBroke', 1); if (this.allowsEdge()) this.haptic?.('detent', 1); }

  ground(press: number, silk: number, dt: number) {
    Object.assign(this.next, { silk, press, side: 0.2, felt: 0 });
    this.travelled += (0.6 + 2 * press) * dt;
    this.isLeaning = true;
  }

  wiped(distance: number) {
    Object.assign(this.next, { side: 0, felt: 1, press: 0.5, silk: 0, push: 0 });
    this.advance(distance);
  }

  drew(dabs: readonly Dab[], groundAt: (place: Pair) => Ground, side: number, press: number, silk: number) {
    Object.assign(this.next, { side, felt: 0, press, silk });
    let whole = 0;
    for (const { start, end } of dabs) {
      const far = gap(start, end);
      if (far <= 0) continue;
      whole += far;
      this.follow([(end[0] - start[0]) / far, (end[1] - start[1]) / far], far);
      this.cross(groundAt(end), far);
      [this.next.across, this.next.up] = end;
    }
    this.advance(whole);
  }

  update(dt: number) {
    if (dt <= 0) return;
    const { next } = this, pace = this.travelled / dt;
    this.stillFor = this.travelled > 0 ? 0 : this.stillFor + dt;
    this.travelled = 0; this.sinceTap += dt; this.sinceTurn += dt; this.sinceCall += dt;
    next.speed += (pace - next.speed) * toward(pace > next.speed ? 40 : 26, dt);
    next.weight = smooth(0.08, 1.1, next.speed) * clamp(Math.sqrt(next.speed / 9), 0.56, 1.15) * (0.42 + 0.95 * next.press) * (this.isLeaning ? 0.62 : 1);
    this.isLeaning = false;
    if (next.speed < 0.08) next.speed = next.weight = 0;
    if (this.rub.weight > 0 || next.weight > 0 || this.sinceCall > callEvery) { this.speaker.send({ rub: next }); this.sinceCall = 0; }
    this.rub = { ...next };
  }

  private follow(way: Pair, far: number) {
    const isNew = !this.heading[0] && !this.heading[1], bend = isNew ? 1 : lean(way, this.heading);
    if (bend < 0.35 && this.straight > cornerEvery) { this.turned((1 - bend) / 2); this.heading = way; }
    else {
      const blend = Math.min(1, far * 5);
      this.heading = straightened([this.heading[0] + way[0] * blend, this.heading[1] + way[1] * blend], way);
    }
    this.straight += far;
    this.next.push += (lean(way, awayFromHand) - this.next.push) * Math.min(1, far * 9);
    this.next.settled = smooth(0.5, 2.6, this.straight);
  }

  private turned(sharpness: number) {
    const { silk } = this.next, fresh = 0.40 + 0.60 * smooth(0.05, 0.3, this.sinceTurn);
    this.straight = this.sinceTurn = 0;
    const grip = Math.min(1, varied(0.35 + 0.60 * sharpness, 0.12) * fresh * (1 - 0.5 * silk));
    this.say('turned', grip, 1, silk);
    if (this.allowsEdge()) this.haptic?.('detent', grip);
  }

  private cross(ground: Ground, far: number) {
    const { next } = this, blend = Math.min(1, far * 16), wasOnChalk = this.isOnChalk;
    next.coat += (ground.coat - next.coat) * blend; next.film += (ground.film - next.film) * blend;
    this.isOnChalk = ground.coat > (wasOnChalk ? 0.12 : 0.30);
    this.sinceCrossing += far;
    if (!this.isOnChalk || wasOnChalk || this.sinceCrossing <= crossingEvery || next.side >= 0.3) return;
    this.sinceCrossing = 0;
    const ridge = Math.min(1, 0.35 + 0.6 * ground.coat);
    this.say('crossed', ridge, 1, next.silk);
    if (this.allowsEdge()) this.haptic?.('detent', 0.35 + 0.45 * ridge);
  }

  private advance(distance: number) {
    const { next } = this;
    if (distance > 0 && this.stillFor > restBefore && next.felt < 0.5) this.say('brokeAway', varied(0.55, 0.6), 1, next.silk);
    if (distance > 0) this.stillFor = 0;
    this.travelled += distance; this.stroke += distance;
    const snag = this.tooth.cross(distance, this.rub.speed);
    if (snag === null) return;
    const hurry = smooth(6, 34, this.rub.speed), even = (1 - 0.7 * next.felt) * (1 - 0.5 * next.silk) * (1 - 0.3 * next.side) * (1 - 0.45 * next.coat);
    const grip = Math.min(1, snag * (0.42 + 0.80 * next.press) * (1 - 0.5 * hurry) * even * (1 + 0.25 * next.push));
    if (next.felt < 0.5) this.say('caught', grip, 1, next.silk);
    if (this.allowsTooth(0.075 + 0.05 * Math.random() + 0.03 * hurry)) this.haptic?.('detent', grip);
  }
}
