import type { ChalkBoard } from './board';
import { ChalkDust } from './dust';
import { ChalkEraser, spareEraser } from './eraser';
import { ChalkForce } from './force';
import { Chance, clamp, gap, layout, smooth, onBoard, shareWithin, type Pair, type Place } from './layout';
import { ChalkLine, towards } from './line';
import { eraserTool, makeOf, onTray, plainWhite, type ChalkMake } from './makes';
import { mostHeld } from './scene-shaders';
import type { ChalkStage } from './stage';
import { ChalkPiece, ChalkStick, restingAt } from './stick';
import { StrokeLog } from './strokes';
import type { Dab } from './trace';
import type { Spot, Tray } from './tray';
import { add, times } from './vectors';
import { ChalkView } from './view';
import type { ChalkVoice } from './voice';

export type Tool = number;
interface Hand { tool: Tool; recorded: Tool; make: ChalkMake | null; path: Pair[]; begunAt: Pair; glass: Pair; line: ChalkLine | null; reached: Pair; isOverLedge: boolean; isLifted: boolean; borrowedFrom: Tool | null; sinceCrumb: number; drawn: number; startedAt: number; age: number; untraced: number; isGuided: boolean; isCutShort: boolean }
interface Finger { glass: Pair; contact: number; pencil: number | null; isPrecise: boolean; isPulling?: boolean; isRubbing?: boolean }

const boomAt = 0.9, quietStrike = 0.3, takeBackTime = 0.16, takeBackReach = 0.5, restingReach = 0.08, restingTime = 1.5, tapSlack = 0.05, edgeMargin = 0.05, edgeSlack = 0.15, borrowTime = 0.25, landingSteps = 5, alongLedge = 0.05, trayHeight = 0.2, jointRest = 0.12, readyClearance = 0.3, tapReach = 0.05, tapTime = 0.2, hoverLift = 0.2, hoverRests = 3, nearlyHome = 1.02, farFromHome = 1.15;
const calmLanding = 0.6;
const rollers = [layout.boardTop - layout.roller, layout.ledgeTop];

interface Tools { sticks: ReadonlyMap<Tool, ChalkStick>; eraser: ChalkEraser; dust: ChalkDust; piece: ChalkPiece | null; chosen: Tool }

function shedBy({ kind, tilts, grit }: ChalkMake, power: number) {
  if (kind === 'soft' || kind === 'thin') return quietStrike;
  return (0.35 + 0.65 * grit) * (tilts ? 1 : calmLanding + (1 - calmLanding) * smooth(0.5, 0.85, power));
}

export class Chalk {
  readonly view = new ChalkView();
  readonly log = new StrokeLog();
  chosen: Tool = plainWhite;
  tempo = 1;
  firmness = 1;
  isViewHeld = false;
  isVisiting = false;
  isComingHome = false;
  goHome: (() => void) | null = null;
  isCovered = false;
  get isHoldingBack() { return this.isComingHome && this.late.length > 0; }
  get hasHeldStrokes() { return this.late.length > 0; }
  isWaitingToWrite = false;
  private cut: ReadonlySet<number> | null = null;
  private late: { at: number; glass?: Pair; act: () => void }[] = [];
  private readonly lateFingers = new Set<number>();
  private isLateFromAfar = false;
  private isPrecise = false;
  unseenRoll: number | null = null;
  wrote: (() => void) | null = null;
  interrupted: (() => void) | null = null;
  slateTapped: ((slot: number) => void) | null = null;
  private tapping: { slot: number; glass: Pair; passing: Finger | null } | null = null;
  private puttingBack: Pair | null = null;
  private away: Pair | null = null;
  private lastChalk: Tool = plainWhite;
  private turnedFrom: Tool | null = null;
  private stowed: Tools | null = null;
  private hovering: { glass: Pair; age: number; still: number } | null = null;
  private readonly spots: Spot[];
  private sticks: ReadonlyMap<Tool, ChalkStick>;
  private eraser: ChalkEraser;
  private dust = new ChalkDust();
  private force = new ChalkForce();
  private hand: Hand | null = null;
  private readonly glasses = new Map<number, Pair>();
  private readonly random = new Chance(90210);
  private isMoving = false;
  private isTidy = false;
  private isCalm = false;
  private sinceLift = 10;
  private sinceBoom = 10;
  private run = 0;
  private crumbEvery = 7;
  private piece: ChalkPiece | null = null;
  private time = 0;
  private daylight = 0;
  private rolled = { at: 0, far: 0, stillFor: 0, sinceJoint: 1 };

  constructor(private readonly board: ChalkBoard, private readonly stage: ChalkStage, private readonly tray: Tray, private readonly voice: ChalkVoice, private readonly onChoose: (tool: Tool) => void = () => {}) {
    this.spots = tray.spots.map(spot => ({ ...spot }));
    this.sticks = this.newSticks(); this.eraser = this.newEraser();
    this.readyTools();
    this.stickOf(plainWhite).holdReady();
  }
  private spotFor(tool: Tool) { return this.spots.find(spot => spot.tool === tool)!; }
  private newSticks() {
    const tools = [...new Set(this.spots.map(({ tool }) => tool))].filter(tool => tool !== eraserTool);
    return new Map(tools.map(tool => [tool, new ChalkStick(tool, makeOf(tool)!, this.spotFor(tool))]));
  }
  private newEraser() { return new ChalkEraser(this.spotFor(eraserTool)); }
  private stickOf(tool: Tool) { return this.sticks.get(tool)!; }
  private toolOf(tool: Tool) { return tool === eraserTool ? this.eraser : this.stickOf(tool); }

  framed(aspect: number) { if (aspect > 0) this.view.aspect = aspect; }

  get heldChalk() { return this.chosen === eraserTool ? this.lastChalk : this.chosen; }
  freshTools(held = this.heldChalk) {
    this.dropFingers();
    this.hand = null;
    this.tempo = this.firmness = 1; this.isViewHeld = false; this.unseenRoll = null; this.interrupted = null;
    this.force = new ChalkForce();
    if (this.stowed) Object.assign(this, this.stowed);
    this.stowed = null;
    const tool = this.toolOf(this.chosen);
    if (!tool.isFree) tool.release();
    this.choose(held);
    if (this.toolOf(held).course !== 'waiting') this.toolOf(held).release();
  }
  stowTools() {
    if (this.stowed) return;
    if (this.hand) this.finishWriting(this.hand);
    this.stowed = this.shown;
    this.sticks = this.newSticks(); this.eraser = this.newEraser(); this.dust = new ChalkDust(); this.piece = null;
    this.dust.isCalm = this.isCalm;
  }
  private get shown(): Tools { const { sticks, eraser, dust, piece, chosen } = this; return this.stowed ?? { sticks, eraser, dust, piece, chosen }; }
  private moveStowed({ sticks, eraser, dust, piece }: Tools, dt: number) {
    sticks.forEach((stick, tool) => { stick.ready = this.stickOf(tool).ready; stick.update(dt); });
    eraser.ready = this.eraser.ready; eraser.update(dt);
    dust.update(dt, this.time, this.view.centre[0]); piece?.update(dt);
  }
  hover(glass: Pair | null) {
    this.hovering = glass && { glass, age: this.hovering?.age ?? 0, still: 0 };
  }

  calm(isCalm: boolean) { this.isCalm = this.view.isCalm = this.dust.isCalm = this.stage.isCalm = this.stage.slates.isCalm = isCalm; }
  letGo() { this.lateFingers.forEach(id => this.later(() => this.end(id))); this.lateFingers.clear(); this.dropFingers(); }
  private dropFingers() { this.tapping = this.puttingBack = this.away = null; for (const id of [...this.glasses.keys()]) this.ended(id); this.isMoving = false; this.view.hold([]); }
  settle() { if (this.hand) this.finishWriting(this.hand); this.log.end(); }
  abandon() {
    if (!this.cut) { this.late = []; this.lateFingers.clear(); }
    if (this.hand) this.discard(this.hand);
    this.letGo();
  }
  private discard(hand: Hand) {
    if (hand.isOverLedge || !this.board.takeBack()) return this.travel();
    this.log.drop();
    this.toolOf(hand.tool).release();
    this.hand = null;
  }
  get isTravelling() { return this.isMoving; }
  get isBusy() { return this.glasses.size > 0 || !!this.hand; }

  choose(tool: Tool) {
    if (tool === this.chosen) return;
    if (this.hand) this.finishWriting(this.hand);
    this.toolOf(this.chosen).putAway();
    this.lastChalk = this.heldChalk;
    this.chosen = tool;
    this.onChoose(tool);
  }

  private comeFrom(spot: Spot) { const tool = this.toolOf(spot.tool); if (tool.course === 'resting') tool.comeFrom(spot); }

  swapEraser() { this.pick(this.chosen === eraserTool ? this.lastChalk : eraserTool); }
  pickInFront(place: number) { const tool = this.tray.inFront[place]; if (tool !== undefined) this.pick(tool); }
  pick(tool: Tool, spot?: Spot) {
    if (this.interrupted || tool === this.chosen || !this.isFree(tool)) return;
    this.choose(tool);
    if (spot) this.comeFrom(spot);
    this.toolOf(tool).release();
    this.voice.pickedUp();
  }

  began(id: number, finger: Finger) {
    const { glass } = finger;
    if (this.interrupted) {
      if (this.isWaitingToWrite) this.beginLater(id, finger);
      return this.interrupted();
    }
    if (this.isCovered) return this.beginLater(id, finger);
    if (this.isVisiting && !this.glasses.size && this.slotAt(glass) === null) this.goHome?.();
    if (this.isComingHome) return this.bringHome(id, finger);
    this.catchUp();
    this.begin(id, finger);
  }
  private bringHome(id: number, finger: Finger) {
    if (!this.late.length) this.isLateFromAfar = this.view.homeScale > farFromHome;
    this.view.isHurried = true;
    this.beginLater(id, finger);
  }
  private beginLater(id: number, finger: Finger) { this.lateFingers.add(id); this.later(() => this.begin(id, finger), finger.glass); }
  private turnOver() { if (this.chosen !== eraserTool) { this.turnedFrom = this.chosen; this.pick(eraserTool); } }
  private turnBack() {
    if (this.turnedFrom !== null) this.pick(this.turnedFrom);
    this.turnedFrom = null;
  }
  private begin(id: number, finger: Finger) {
    const { glass, contact, pencil, isPrecise, isPulling, isRubbing } = finger;
    if (this.glasses.size >= 2) return;
    const passing = this.isVisiting ? finger : null;
    this.isVisiting = false; this.isPrecise = isPrecise;
    if (this.hand && !this.glasses.size) this.finishWriting(this.hand);
    if (!this.glasses.size) this.force.touched(contact, pencil);
    this.glasses.set(id, glass);
    if (this.glasses.size > 1) { this.tapping = this.puttingBack = null; return this.travel(); }
    this.view.stopGlide();
    if (isPulling) return this.travel();
    const { view } = this, place = view.spot(glass), slot = this.slotAt(glass);
    if (slot !== null) { this.tapping = { slot, glass, passing }; return this.travel(); }
    if (this.isOnLedge(glass) || (!isPrecise && this.isAtTray(glass))) {
      const spot = this.spotAt(glass);
      this.puttingBack = spot?.tool === eraserTool && this.chosen === eraserTool ? glass : null;
      if (spot) this.take(spot, place, glass); else this.travel(true);
    } else if (this.isOffBoard(place)) {
      if (this.stage.nudgeLamp(view.eye, view.direction(glass))) this.voice.toolSettled();
      this.travel();
    } else {
      if (isRubbing) this.turnOver();
      const tool = this.freeTool();
      if (tool !== null) this.start(tool, place, glass);
    }
  }

  moved(id: number, finger: Finger) {
    if (this.lateFingers.has(id)) return this.later(() => this.move(id, finger), finger.glass);
    this.move(id, finger);
  }
  private move(id: number, finger: Finger) {
    const { glass, contact, pencil } = finger;
    if (!this.glasses.has(id)) return;
    this.glasses.set(id, glass);
    if (this.tapping && gap(glass, this.tapping.glass) > tapSlack) {
      const { passing } = this.tapping;
      this.tapping = null;
      if (passing) return this.writePast(id, passing, finger);
    }
    if (this.puttingBack && gap(glass, this.puttingBack) > tapSlack) this.puttingBack = null;
    if (this.isMoving) return this.view.drag([...this.glasses.values()]);
    this.force.touched(contact, pencil);
    const spot = this.view.spot(glass);
    if (this.away) return this.comeBack(this.away, spot, glass);
    if (!this.hand || this.hand.isLifted) return;
    if (this.slidesAlong(this.hand, glass)) return this.travel(true);
    if (this.leavesBoard(this.hand, spot)) return this.goAway(this.hand, spot);
    this.hand.path.push(spot);
    this.hand.glass = glass;
  }

  private slidesAlong({ isOverLedge, begunAt }: Hand, [x, y]: Pair) {
    return isOverLedge && Math.abs(x - begunAt[0]) > alongLedge && Math.abs(x - begunAt[0]) > 1.4 * Math.abs(y - begunAt[1]);
  }
  private leavesBoard({ tool, isOverLedge }: Hand, finger: Pair) {
    return tool !== eraserTool && !isOverLedge && shareWithin(this.view.centre, this.reachedBy(tool, finger), edgeMargin - edgeSlack * Math.min(1, this.view.scale)) < 1;
  }
  private goAway(hand: Hand, finger: Pair) {
    const last = hand.path.at(-1) ?? this.view.spot(hand.glass);
    hand.path.push(towards(last, finger, shareWithin(this.reachedBy(hand.tool, last), this.reachedBy(hand.tool, finger), edgeMargin)));
    hand.isLifted = hand.isCutShort = true;
    this.away = finger;
  }
  private comeBack(from: Pair, finger: Pair, glass: Pair) {
    this.away = finger;
    const tool = this.chosen;
    if (shareWithin(this.view.centre, this.reachedBy(tool, finger), edgeMargin) < 1) return;
    if (this.hand) this.finishWriting(this.hand);
    if (!this.isFree(tool)) return;
    this.away = null;
    const inside = 1 - shareWithin(this.reachedBy(tool, finger), this.reachedBy(tool, from), edgeMargin);
    this.start(tool, towards(from, finger, inside), glass);
    this.hand!.path.push(finger);
  }

  private writePast(id: number, begun: Finger, reached: Finger) {
    this.glasses.delete(id); this.isMoving = false; this.view.hold([]);
    this.goHome?.();
    this.bringHome(id, begun); this.moved(id, reached);
  }

  ended(id: number) {
    if (this.lateFingers.delete(id)) return this.later(() => this.end(id));
    this.end(id);
  }
  private later(act: () => void, glass?: Pair) { this.late.push({ at: performance.now(), act, glass }); }
  turnPage() {
    if (!this.isHoldingBack || this.cut) return false;
    this.cut = new Set(this.lateFingers);
    this.later(() => { this.isCovered = true; });
    return true;
  }
  endPage() { this.isCovered = false; this.cut = null; }
  private get isLateTap() {
    const [first, ...others] = this.late.flatMap(({ glass }) => glass ? [glass] : []);
    return this.isLateFromAfar && !this.lateFingers.size && !!first && others.every(glass => gap(glass, first) < tapSlack);
  }
  private catchUp() {
    if (this.isCovered) return;
    if (this.isComingHome) {
      if (this.view.isTurning) return;
      if (this.late.length && this.view.homeScale > nearlyHome) return this.goHome?.();
      this.isComingHome = this.view.isHurried = false;
      if (this.isLateTap && !this.cut) this.late = [];
    }
    if (!this.late.length || this.interrupted || this.isWaitingToWrite) return;
    const { late, cut } = this, stillDown = [...this.lateFingers];
    let last = late[0].at;
    this.late = []; this.lateFingers.clear();
    for (const [index, { at, act }] of late.entries()) {
      if (this.hand && !this.hand.isLifted) this.hand.untraced += (at - last) / 1000;
      last = at;
      act();
      if (!this.isCovered) continue;
      this.late = late.slice(index + 1);
      for (const id of stillDown) if (!cut?.has(id)) this.lateFingers.add(id);
      return;
    }
  }
  private end(id: number) {
    if (!this.glasses.delete(id)) return;
    if (!this.isMoving) {
      if (this.hand) this.hand.isLifted = true;
      this.away = null;
      if (this.puttingBack) this.pick(this.lastChalk);
      this.puttingBack = null;
      this.turnBack();
      return;
    }
    this.view.loosen([...this.glasses.values()]);
    if (this.glasses.size) return;
    this.isMoving = false;
    this.turnBack();
    const { tapping } = this;
    this.tapping = null;
    if (tapping) this.slateTapped?.(tapping.slot);
  }

  get roll() { return this.unseenRoll ?? this.view.roll; }
  private onLoop([x, y]: Pair): Pair { return [x, y + this.roll]; }
  private inRoom([x, y]: Pair): Pair { return [x, y - this.roll]; }

  guide(tool: Tool, spot: Pair, press: number) {
    if (this.hand) this.finishWriting(this.hand);
    this.view.stopGlide();
    this.board.roll = this.roll;
    const place = this.inRoom(spot);
    this.choose(onTray(tool));
    this.force.script = { press, isStill: false };
    this.hand = { ...this.newHand(onTray(tool), place, [0, 0], false), recorded: tool, make: makeOf(tool) ?? null, reached: place, isGuided: true };
    if (tool === eraserTool) this.eraser.land(this.firmness !== 1); else this.stickOf(onTray(tool)).strike();
  }
  guided(places: readonly Pair[], press: number, isStill: boolean) {
    if (!this.hand?.isGuided) return;
    this.force.script = { press, isStill };
    this.hand.path.push(...places.map(place => this.inRoom(place)));
  }
  guideEnds() { if (this.hand?.isGuided) this.hand.isLifted = true; }

  update(dt: number) {
    this.catchUp();
    const { view, voice, dust, eraser } = this;
    this.force.lightness = Math.min(1, view.scale);
    this.sinceLift += dt; this.sinceBoom += dt;
    this.force.wait(dt); this.log.wait(dt * this.tempo);
    const [fromX, fromY] = view.centre;
    if (this.unseenRoll === null) { view.update(dt); this.hearRoll(dt); }
    if (this.hand) this.shiftWithBoard(this.hand, this.board.roll - this.roll);
    this.board.roll = this.roll;
    const used = this.hand?.tool ?? null;
    if (this.hand) this.play(this.hand, view.centre[0] !== fromX || view.centre[1] !== fromY, dt);
    this.readyTools(dt);
    this.sticks.forEach((stick, tool) => {
      if (used === tool || !stick.update(dt)) return;
      voice.putBack(true);
      if (this.chosen === tool) stick.release();
    });
    if (used !== eraserTool && eraser.update(dt)) voice.putBack(false);
    dust.update(dt, this.time, view.centre[0]);
    dust.landings.forEach(landing => voice.crumbLanded(landing));
    this.fall(dt);
    voice.update(dt);
  }

  private shiftWithBoard(hand: Hand, by: number) {
    if (!by) return;
    const shifted = ([x, y]: Pair): Pair => [x, y + by];
    hand.line?.shift(by);
    hand.reached = shifted(hand.reached);
    if (hand.isGuided) hand.path = hand.path.map(shifted);
  }

  private hearRoll(dt: number) {
    const { rolled, view: { roll }, voice } = this, moved = roll - rolled.at;
    if (dt <= 0) return;
    const joints = (at: number) => rollers.map(height => Math.floor((at + height - layout.boardTop) / layout.section));
    const isPassing = joints(roll).some((count, index) => count !== joints(rolled.at)[index]);
    rolled.at = roll; rolled.far += Math.abs(moved);
    rolled.stillFor = Math.abs(moved) > 0.02 * dt ? 0 : rolled.stillFor + dt;
    rolled.sinceJoint += dt;
    if (isPassing && rolled.sinceJoint > jointRest && Math.abs(moved) < layout.section) { voice.jointPassed(Math.abs(moved) / dt); rolled.sinceJoint = 0; }
    if (rolled.stillFor < 0.05) return;
    if (rolled.far > 0.8) voice.rollStopped();
    rolled.far = 0;
  }

  show(dt: number, isTidy = false) {
    if (this.stowed && dt > 0) this.moveStowed(this.stowed, dt);
    const { sticks, eraser, piece, dust, chosen } = this.shown, { view, spots } = this;
    this.time += dt;
    if (!this.isCalm || this.daylight === 0) this.daylight = this.time;
    const isUp = (tool: { course: string }) => tool.course !== 'resting' && !this.isTidy;
    const held = [...sticks.values()].filter(isUp).sort((a, b) => Number(b.tool === chosen) - Number(a.tool === chosen)).slice(0, mostHeld), empty = new Set([...held, ...isUp(eraser) ? [eraser] : []].map(({ spot }) => spot)), full = spots.filter(spot => !empty.has(spot));
    const lying = full.flatMap(spot => { const make = makeOf(spot.tool); return make ? [{ make, pose: restingAt(spot, make), length: spot.length }] : []; });
    this.stage.show({ held, lying, eraser: isUp(eraser) ? eraser : null, spareErasers: full.filter(({ tool }) => tool === eraserTool).map(spareEraser), piece, dust: isTidy ? dust.cleared() : dust, view, time: this.daylight, dt });
  }

  showTidy() { this.isTidy = true; this.show(0, true); this.isTidy = false; }

  private play(hand: Hand, hasMoved: boolean, dt: number) {
    hand.age += dt; hand.untraced += dt;
    if (!hand.path.length && !hand.isLifted && !hand.isGuided && hasMoved) hand.path.push(this.view.spot(hand.glass));
    const [x, y] = hand.reached;
    if (hand.tool === eraserTool) this.wipe(hand, dt); else this.draw(hand, this.stickOf(hand.tool), dt);
    const isLanding = hand.tool === eraserTool ? this.eraser.course === 'landing' : this.stickOf(hand.tool).course === 'striking';
    if (!hand.isOverLedge && !isLanding && !this.isViewHeld) this.view.follow(hand.reached, [hand.reached[0] - x, hand.reached[1] - y], hand.startedAt, dt);
    if (hand.isLifted && !isLanding && !hand.path.length) this.finish();
  }

  private readyTools(dt = 0) {
    const { view } = this, lift = 0.55 * clamp(view.scale, 0.6, 3), [x, y] = view.spot([Math.min(view.aspect * 0.56, 0.5), -0.36], lift);
    const above = (clearance: number, aside = 0): Place | null => view.isFar ? null : [x + aside, Math.max(y, layout.ledgeTop + clearance), lift];
    this.sticks.forEach(stick => { stick.ready = above(readyClearance + stick.length * Math.max(0, -layout.heldAxis[1])); });
    this.eraser.ready = above(readyClearance + layout.eraserHalf[0], 0.1 * view.scale);
    this.followHover(dt);
  }
  private followHover(dt: number) {
    const { hovering, chosen, view } = this, tool = this.toolOf(chosen);
    if (hovering) { hovering.still += dt; if (this.hand) hovering.glass = this.hand.glass; }
    const edge = view.height / 2 * view.aspect;
    this.sticks.forEach(stick => { stick.sweep = { middle: view.centre[0], edge }; });
    const isFollowing = !!hovering && !this.isMoving && !this.isHoldingBack && !this.isVisiting && hovering.still < hoverRests && !view.isFar && (!!this.away || this.feelAt(hovering.glass) === 'write');
    [...this.sticks.values(), this.eraser].forEach(each => { if (each !== tool || !isFollowing) each.following = 0; });
    if (!isFollowing) return;
    const lift = hoverLift * Math.min(1, view.scale);
    tool.following += dt; tool.ready = [...onBoard(view.spot(hovering.glass, lift), 0.05), lift];
  }

  isOnLedge(glass: Pair) { return this.view.spot(glass)[1] < layout.ledgeTop || !!this.spotAt(glass); }

  private isAtTray(glass: Pair) { return this.view.spot(glass, layout.restDepth)[1] < layout.ledgeTop + trayHeight; }

  feelAt(glass: Pair): 'press' | 'pull' | 'write' {
    if (this.slotAt(glass) !== null) return 'press';
    if (this.isOnLedge(glass)) return this.spotAt(glass) ? 'press' : 'pull';
    const place = this.view.spot(glass);
    return this.isOffBoard(place) ? 'pull' : 'write';
  }
  private slotAt(glass: Pair) { return this.stage.slates.slotAt(this.view.eye, this.view.direction(glass)); }
  private spotAt(glass: Pair) {
    const [x, y] = this.view.spot(glass, layout.restDepth);
    if (y < layout.ledgeTop - 0.3 * this.view.scale) return null;
    const spot = this.near(x), above = y - layout.ledgeTop - 0.1 * this.view.scale;
    return spot && above < (makeOf(spot.tool)?.radius ?? layout.eraserThickness / 2) * 2 ? spot : null;
  }
  private isOffBoard([x, y]: Pair) {
    const room = 0.4 * this.view.scale;
    return Math.abs(x) > layout.boardWidth / 2 + room || y > layout.boardTop + room;
  }

  private letFall({ tool, borrowedFrom, age }: Hand, isReaching: boolean) {
    this.hand = null;
    this.toolOf(tool).release();
    if (borrowedFrom !== null && (isReaching || age < borrowTime)) this.pick(borrowedFrom);
  }
  private travel(isReaching = false) {
    const young = this.hand, stick = young && this.sticks.get(young.tool);
    if (young?.isOverLedge) this.letFall(young, isReaching);
    else if (young && stick && (stick.course === 'striking' || (young.age < takeBackTime && young.drawn < takeBackReach) || (young.age < restingTime && young.drawn < restingReach))) {
      if (stick.course !== 'striking') { this.board.takeBack(); this.log.drop(); }
      stick.release();
      this.hand = null;
    } else if (young) this.finish();
    this.isMoving = true; this.away = null; this.puttingBack = null;
    this.view.hold([...this.glasses.values()], isReaching);
  }

  private isFree(tool: Tool) { return this.toolOf(tool).isFree; }
  private freeTool(): Tool | null { return this.isFree(this.chosen) ? this.chosen : [...this.sticks.values()].find(stick => stick.isFree)?.tool ?? null; }

  private near(x: number): Spot | null {
    const away = ({ x: middle, length }: Spot) => Math.abs(x - middle) - length / 2;
    const best = this.spots.reduce((nearest, spot) => away(spot) < away(nearest) ? spot : nearest);
    return away(best) < 0.22 * Math.max(1, this.view.scale) && this.isFree(best.tool) ? best : null;
  }

  private newHand(tool: Tool, finger: Pair, glass: Pair, isOverLedge: boolean): Hand {
    return { tool, recorded: tool, make: makeOf(tool) ?? null, path: [finger], begunAt: glass, glass, line: null, reached: this.aim(tool, finger), isOverLedge, isLifted: false, borrowedFrom: null, sinceCrumb: 0, drawn: 0, startedAt: finger[0], age: 0, untraced: 0, isGuided: false, isCutShort: false };
  }

  private take(spot: Spot, finger: Pair, glass: Pair) {
    const before = this.chosen, { tool } = spot;
    this.choose(tool); this.comeFrom(spot);
    this.hand = { ...this.newHand(tool, finger, glass, true), borrowedFrom: before };
    this.toolOf(tool).carry();
    this.voice.pickedUp();
  }

  private start(tool: Tool, finger: Pair, glass: Pair) {
    this.hand = this.newHand(tool, finger, glass, false);
    if (tool === eraserTool) this.eraser.land(); else this.stickOf(tool).strike();
  }

  private reachedBy(tool: Tool, [x, y]: Pair): Pair {
    const reach = this.isPrecise ? 0 : Math.min(3.4, this.view.scale), [offX, offY] = tool === eraserTool ? layout.eraserReach : layout.chalkReach;
    return [x + offX * reach, y + offY * reach];
  }
  private aim(tool: Tool, finger: Pair): Pair { return onBoard(this.reachedBy(tool, finger), tool === eraserTool ? 0.2 : edgeMargin); }

  private aimed({ tool, isGuided }: Hand, place: Pair) { return isGuided ? place : this.aim(tool, place); }

  private finishWriting(hand: Hand) {
    if (hand.isLifted) for (let step = 0; step < landingSteps && this.hand === hand; step++) this.play(hand, false, 1 / 60);
    if (this.hand) this.finish();
  }

  private finish() {
    const { hand } = this;
    if (!hand) return;
    this.hand = null; this.force.script = null;
    const isTap = hand.drawn < tapReach && hand.age < tapTime && !hand.isGuided && !hand.isOverLedge && !hand.isCutShort;
    if (isTap && this.view.isFar) return this.comeCloser(hand);
    const meant = isTap ? this.toolBelow(hand.glass) : null;
    if (meant) { this.unmake(hand); return this.pick(meant.tool, meant); }
    if (hand.isOverLedge) this.view.glideHome();
    this.log.end();
    if (!hand.isGuided) this.wrote?.();
    if (hand.tool === eraserTool) {
      if (this.eraser.course === 'wiping') this.voice.feltLifted();
      this.eraser.release();
      this.board.endStep(this.log.strokes.length);
      return;
    }
    const stick = this.stickOf(hand.tool), { make } = hand;
    if (hand.line && make) {
      this.board.draw(hand.line.finish(), make);
      this.board.lifted(); this.view.wrote(hand.line.tip, hand.startedAt); this.voice.lifted(make.hush);
    }
    this.board.endStep(this.log.strokes.length);
    stick.release();
    if (stick.isStub) stick.putAway();
    if (isTap) this.force.tapped(hand.reached);
    this.sinceLift = 0;
  }

  private unmake({ tool }: Hand) {
    this.board.takeBack(); this.log.drop();
    this.toolOf(tool).release();
  }
  private comeCloser(hand: Hand) {
    this.unmake(hand);
    this.view.comeTo(hand.reached);
  }
  private toolBelow(glass: Pair): Spot | null {
    const [x, y] = this.view.spot(glass, layout.restDepth), spot = y < layout.ledgeTop + layout.ledgeGrip ? this.near(x) : null;
    return spot?.tool === this.chosen ? null : spot;
  }

  undo(): boolean {
    this.settle();
    if (!this.board.stepBack(this.log.strokes.length)) return false;
    this.log.fill(this.log.strokes.slice(0, -1));
    return true;
  }

  private fall(dt: number) {
    if (!this.piece) return;
    this.piece.update(dt);
    if (this.piece.hasLanded) this.voice.crumbLanded(1);
    if (this.piece.isGone) this.piece = null;
  }

  private leavesLedge(hand: Hand) {
    const last = hand.path[hand.path.length - 1];
    return hand.isOverLedge && !!last && last[1] > layout.ledgeTop + layout.ledgeGrip * Math.max(1, this.view.scale);
  }

  private draw(hand: Hand, stick: ChalkStick, dt: number) {
    if (this.leavesLedge(hand)) { hand.isOverLedge = false; hand.path = hand.path.slice(-1); stick.strike(); }
    const { path } = hand, goal = path.length ? this.aimed(hand, path[path.length - 1]) : hand.reached;
    if (hand.isOverLedge) { stick.update(dt, goal); hand.path = []; hand.reached = goal; return; }
    if (stick.course === 'striking') {
      const first = path.length ? this.aimed(hand, path[0]) : hand.reached;
      if (stick.update(dt, first)) this.land(hand, stick, first);
      return;
    }
    const before = hand.line?.tip ?? goal;
    this.trace(hand, stick, dt);
    const tip = hand.line?.tip ?? goal;
    stick.update(dt, tip, [tip[0] - before[0], tip[1] - before[1]], hand.line?.side);
    hand.reached = goal;
  }

  private land(hand: Hand, stick: ChalkStick, place: Pair) {
    const { board, dust, stage, voice, random } = this, { make } = hand;
    if (!make) return;
    const power = this.force.land(place, this.sinceLift, this.view.scale), shed = power * shedBy(make, power), marked = make.tilts ? shed : shed * smooth(0.5, 0.85, power), ground = board.coatAt(place);
    hand.line = new ChalkLine(place, this.run, power, make);
    if (!hand.isGuided) board.beginStep();
    this.log.begin(hand.recorded, this.onLoop(place), power);
    if (marked > 0.02) board.strike(place, marked, make.colour, random.range(0, 50));
    board.draw([hand.line.opening], make);
    dust.strike(place, shed, make.colour);
    stage.knock(power);
    voice.strike(power, make.hush, stick.length * make.ring, place, ground);
    if (power >= boomAt) this.boom(place, stick);
    hand.path.shift();
    hand.reached = place; hand.startedAt = place[0];
  }

  private boom(place: Pair, stick: ChalkStick) {
    const { dust, stage, voice, random } = this, { colour, kind } = stick.make;
    if (this.sinceBoom <= 0.12) return;
    this.sinceBoom = 0;
    this.force.vented();
    if (kind === 'smooth' || kind === 'soft') { dust.bloom(place, colour); stage.knock(2.2); voice.bloomed(); return; }
    this.board.strike(place, 1.9, colour, random.range(0, 50));
    dust.boom(place, colour); stage.knock(2.6); voice.boomed();
    if (this.piece || stick.isStub) return;
    const whole = stick.length, lost = stick.snap(), { tip, axis } = stick.pose;
    this.piece = new ChalkPiece(stick.make, lost, add(tip, times(axis, whole - lost)), axis,
      [random.range(1.2, 2.6), random.range(2.4, 3.8), random.range(0.6, 1.4)], random.range(9, 15));
  }

  private grind(line: ChalkLine, make: ChalkMake, dt: number) {
    const { force: { press }, random } = this, loose = 0.012 * make.grit;
    this.board.draw([line.grind(press, [random.range(-1, 1) * loose, random.range(-1, 1) * loose])], make);
    this.dust.grind(line.tip, press, dt, 0.05 + 0.95 * make.grit, make.colour);
    this.voice.ground(press, make.hush, dt);
  }

  private trace(hand: Hand, stick: ChalkStick, dt: number) {
    const { line, make } = hand, { force, board, voice, dust, view, random } = this;
    if (!line || !make || dt <= 0) return;
    const spent = hand.untraced;
    hand.untraced = 0;
    if (!hand.path.length) {
      const rest = line.unfinished;
      force.update(0, 0, dt);
      this.log.move([], force.press, dt * this.tempo);
      if (rest) board.draw(line.follow(rest, 0, force.press, dt * this.tempo), make);
      else if (force.isGrinding) this.grind(line, make, dt);
      return;
    }
    const begun = line.tip, places = hand.path.map(place => this.aimed(hand, place));
    hand.path = [];
    const whole = places.reduce((sum, place, index) => sum + gap(index ? places[index - 1] : hand.reached, place), 0), pace = whole / spent / this.tempo / view.scale;
    force.update(pace, whole / view.scale, dt);
    if (force.isGrinding) this.grind(line, make, dt);
    this.log.move(places.map(place => this.onLoop(place)), force.press, spent * this.tempo);
    const { press } = force, dabs: Dab[] = places.flatMap(place => line.follow(place, pace, press, spent * this.tempo / places.length));
    hand.sinceCrumb += line.takeTurns() * 0.8;
    if (line.takeSkips() > 0) voice.skipped();
    if (!dabs.length) return;
    const far = dabs.reduce((sum, dab) => sum + gap(dab.start, dab.end), 0);
    voice.drew(dabs, (place: Pair) => board.coatAt(place), line.side, press, make.hush);
    board.draw(dabs, make);
    dust.scrape(begun, line.tip, press, dt, 0.06 + 0.94 * make.grit, make.colour);
    hand.drawn += far; this.run += far;
    stick.wear(far * (0.4 + 2.4 * press * press));
    hand.sinceCrumb += far * (0.2 + 6 * press ** 3) * make.grit;
    if (make.kind === 'smooth' || hand.sinceCrumb <= this.crumbEvery) return;
    hand.sinceCrumb = 0; this.crumbEvery = random.range(4.5, 11);
    dust.crumble(line.tip, make.colour); voice.crumbled();
  }

  private wipe(hand: Hand, dt: number) {
    const { eraser, board, dust, stage, voice } = this;
    if (this.leavesLedge(hand)) { hand.isOverLedge = false; hand.path = hand.path.slice(-1); eraser.land(); }
    const wasWiping = eraser.course === 'wiping', isMoving = wasWiping || hand.isOverLedge;
    const places = hand.path.map(place => this.aimed(hand, place)), goal = (isMoving ? places[places.length - 1] : places[0]) ?? hand.reached;
    const moved: Pair = [goal[0] - hand.reached[0], goal[1] - hand.reached[1]], far = Math.hypot(...moved);
    if (isMoving) hand.path = [];
    if (wasWiping) this.log.move(places.map(place => this.onLoop(place)), 0.5, dt * this.tempo);
    if (eraser.update(dt, goal, moved)) {
      if (!hand.isGuided) board.beginStep();
      this.log.begin(hand.tool, this.onLoop(goal), 0.5);
      const shed = eraser.beat(), place: Pair = [eraser.centre[0], eraser.centre[1]];
      voice.feltLanded(shed); if (!this.force.script) board.printFelt([...eraser.contact], eraser.turn, eraser.halves, shed); dust.beat(place, eraser.turn, this.force.script ? shed : shed * 0.16); stage.knock(0.25 + 0.5 * shed);
    }
    if (wasWiping) {
      const { contact, halves } = eraser, sharpness = layout.eraserHalf[0] / halves[0], lift: Pair = [contact[0] - goal[0], contact[1] - goal[1]], raised = ([x, y]: Pair): Pair => [x + lift[0], y + lift[1]];
      let start = raised(hand.reached);
      for (const place of places.map(raised)) {
        board.wipe(start, place, eraser.turn, halves, (1.9 - 0.7 * eraser.load) * this.firmness * sharpness, eraser.load);
        start = place;
      }
      dust.wipe(raised(goal), eraser.turn, moved, dt);
      eraser.fill(far); voice.wiped(far); hand.drawn += far;
    }
    hand.reached = goal;
  }
}
