import { ChalkBoard } from './chalk/board';
import { Chalk } from './chalk/chalk';
import { bindChalkInput } from './chalk/input';
import { printOf } from './chalk/print';
import { inRoom } from './chalk/slates';
import { ChalkStage } from './chalk/stage';
import { colouringTray, makesOn, writingTray } from './chalk/tray';
import { softRed } from './chalk/makes';
import { nearestTurn, type Pair } from './chalk/layout';
import type { Page } from './chalk/pages';
import { boundsOf, type Stroke } from './chalk/strokes';
import { ChalkVoice } from './chalk/voice';
import { crossTo, type Crossing, type Standing } from './crossing';
import { drawingsBeside, nextAfter, shelfOf, slotOf, withFormerGreen, type Drawing } from './drawings';
import { browserHaptics } from './haptics';
import { Keeper, type Kept } from './keeper';
import { Notes, type Note } from './notes';
import { opening, Reading, sweepsOver, windowsOver } from './reading';
import { Sharpness } from './sharpness';
import { holdBoard } from './turn-taking';
import type { Speaker } from './speaker';

const slowest = 1 / 30, step = 1 / 60, sharpest = 2, plainRatio = 1, settledAfter = 6, reopenGap = 30_000, reopenedKey = 'chalk-reopened';
const savingAtMost = 0.6, crossingPace = 1.45, hurriedPace = 3, tilesPerFrame = 3, stepsToRest = 60;
const wallTime = 2, faintWipe = 0.35, layingBudget = 12, shortScreen = 520;

const freshId = () => `${Date.now()}-${Math.random()}`;

export type KeepResult = 'kept' | 'empty' | 'full' | 'failed' | 'busy';
export interface Classroom {
  readonly strokes: readonly Stroke[];
  readonly holdsLetter: boolean;
  replay(letter: readonly Stroke[]): Promise<(() => void) | null>;
  wipe(): Promise<boolean>;
  undo(): Promise<void>;
  readonly isAtStart: boolean;
  lookAt(strokes: readonly Stroke[]): void;
  redo(): Promise<boolean>;
  keep(): Promise<KeepResult>;
  picture(): Promise<Blob | null>;
  lookAtWall(): void;
  readonly isFar: boolean;
  comeBack(): void;
  open(slot: number): void;
  goTo(name: string): Promise<void>;
}
export interface Hung { slot: number; name: string }
interface Room {
  canvas: HTMLCanvasElement; cursor: HTMLElement; buttons: HTMLElement; speaker: Speaker; isOwn: boolean; page: Page | null; crossing: Crossing | null;
  onOpen(): void; onDraw(): void; onAmended(): void; onFull(): void; onUnsaved(): void; onUndoable(isUndoable: boolean): void; onFingersTapped(fingers: number): void; onChoose(tool: number): void; onNotes(hung: readonly Hung[]): void; onNext(name: string): void; onFar(isFar: boolean): void; onTrouble(message: string): void;
}

export function openClassroom({ canvas, cursor, buttons, speaker, isOwn, page, crossing, onOpen, onDraw, onAmended, onFull, onUnsaved, onUndoable, onFingersTapped, onChoose, onNotes, onNext, onFar, onTrouble }: Room): Classroom {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Chalk needs WebGL 2.');

  const isRoomy = !matchMedia('(pointer: coarse)').matches, calmer = matchMedia('(prefers-reduced-motion: reduce)');
  const sharpness = new Sharpness(sharpest, plainRatio), pixelBudget = isRoomy ? 3_200_000 : 2_200_000;
  const tray = page ? colouringTray : writingTray;
  const board = new ChalkBoard(gl, isRoomy, page), stage = new ChalkStage(gl, board, makesOn(tray), isRoomy), haptic = browserHaptics();
  const chalk = new Chalk(board, stage, tray, new ChalkVoice(speaker, (event, strength) => { if (!speaker.isMuffled) haptic?.(event, strength); }), tool => { if (isReady && !reading && !isMoving && !chalk.isWaitingToWrite) onChoose(tool); });
  const input = bindChalkInput(canvas, cursor, chalk, buttons, isActive => { restingFor = 0; if (isActive) returning = 0; }, onFingersTapped);
  const keeper = isOwn ? new Keeper(board, chalk.log, chalk.view, () => { hasFailedToSave = true; onUnsaved(); }) : null, notes = new Notes();
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), programs = [...board.programs, ...stage.everyProgram];
  let found: { board: Kept | null } | null = null, hasLostTurn = false, hasOwnWriting = false, unwipe: (() => void) | null = null, isUndoable = false, undone: Stroke[] = [], isPictureHeld = false, whole: readonly Stroke[] | null = null, endLaying: (() => void) | null = null, letterNote = freshId(), letterStrokes = 0, lastSeen = 0, lastNotes = '', reading: Reading | null = null;
  let drawings: Drawing[] = [], goal: string | null = null, isCrossing = false, isFar = false, hasFailedToSave = false;
  let isReady = false, isStopped = false, isMoving = false, last = 0, returning = 0, wroteAt = 0, restingFor = 0, isOddFrame = false;

  function prepare() {
    if (!found || !programs.every(program => program.isBuilt(parallel))) return;
    stage.bakeRoom(); board.openSome(Infinity); board.touched.clear();
    for (const note of notes.hung) hang(note);
    for (const { page, slot, strokes } of drawings) { stage.showPrint(slot, printOf(strokes, page).print); stage.slates.hang(slot); }
    if (page) { chalk.freshTools(crossing?.held ?? softRed); stage.slates.leaveRoom(slotOf(page)); }
    const arriving = page && crossing && !calmer.matches ? page : null, kept = found.board;
    if (kept && keeper && !arriving) { chalk.view.openAt(kept.across, kept.roll); void bringBack(kept, keeper); }
    found = null;
    isReady = true;
    resize(); if (page) chalk.view.openPage(page.low, page.high); if (arriving) void comeDown(arriving, crossing!, kept);
    board.warm(); stage.warm(); speaker.prepare();
    chalk.update(step); chalk.show(step);
    onOpen();
  }

  function hang({ slot, strokes }: Note) { if (slot !== null) { stage.showPrint(slot, printOf(strokes).print); stage.slates.hang(slot); } }

  function hold(isHeld: boolean) { isCrossing = isMoving = isHeld; stage.slates.pace = isHeld ? crossingPace : 1; }
  function hurry() { if (isCrossing) { stage.slates.pace = hurriedPace; chalk.view.isHurried = true; } }

  function standBack(at: Standing) {
    chalk.view.stand(at);
    speaker.isMuffled = true;
    for (let left = stepsToRest; left > 0; left--) chalk.update(step);
    speaker.isMuffled = false;
  }

  function hideOutline() { if (board.outline) board.outline = { ...board.outline, box: [0, 0, 0, 0] }; }

  async function comeDown(page: Page, at: Standing, kept: Kept | null) {
    const slot = slotOf(page), drawing = board.outline, strokes = kept?.strokes ?? [], { print, region } = printOf(strokes, page);
    hold(true); chalk.isCovered = chalk.isComingHome = true;
    hideOutline(); holdWhole(strokes);
    stage.showPrint(slot, print); stage.slates.hang(slot);
    standBack(at);
    stage.slates.fall(slot, inRoom(region, nearestTurn(0, at.roll)));
    showBoard();
    if (stage.slates.pace > crossingPace) hurry();
    while (stage.slates.isFlying(slot) && !isStopped) await nextFrame();
    board.outline = drawing;
    if (kept && keeper) await bringBack(kept, keeper, true);
    holdWhole(null);
    stage.slates.melt(slot);
    chalk.isCovered = false; hold(false);
  }

  async function saved(keeper: Keeper) {
    await keeper.saveWriting();
    await Promise.race([keeper.save(), pause(savingAtMost)]);
    return !hasFailedToSave || !keeper.hasUnsaved;
  }

  async function goTo(name: string) {
    if (isCrossing) hurry();
    if (!page || !keeper || goal) return;
    goal = name;
    while (!isFree() && !isStopped) await nextFrame();
    if (isStopped) return;
    input.clear(); chalk.settle();
    hold(true); input.setEnabled(false);
    const saving = saved(keeper);
    if (!(calmer.matches ? await saving : await goUp(page, keeper, saving))) {
      goal = null; hold(false); input.setEnabled(true);
      return onUnsaved();
    }
    if (isStopped) return;
    chalk.show(0);
    crossTo(name, chalk.view.standing, chalk.heldChalk, canvas);
  }

  async function goUp(page: Page, keeper: Keeper, saving: Promise<boolean>) {
    const slot = slotOf(page), strokes = [...chalk.log.strokes], { print, region } = printOf(strokes, page);
    stage.showPrint(slot, print);
    stage.slates.form(slot, inRoom(region, chalk.view.goalRoll));
    await formed(slot);
    if (!await saving) { stage.slates.takeAway(slot); return false; }
    keeper.stop(); clearBoard(); holdWhole(strokes); hideOutline();
    await nextFrame();
    stage.slates.letGo(slot); chalk.view.stepBackTo(stage.slates.acrossOf(slot), canvas.clientHeight < shortScreen);
    if (stage.slates.pace > crossingPace) hurry();
    while (stage.slates.isFlying(slot) && !isStopped) await nextFrame();
    return true;
  }

  async function bringBack({ strokes, note, isWiped, pixels }: Kept, keeper: Keeper, isGentle = false) {
    const needsWiping = isWiped && !board.isWiped;
    board.isWiped = isWiped;
    const kept = notes.get(note);
    keeper.note = kept?.id ?? null;
    if (kept && kept.slot !== null) stage.slates.takeAway(kept.slot);
    if (needsWiping) { board.layOut(); board.openSome(Infinity); board.touched.clear(); }
    if (!pixels) return lay(strokes);
    for (let first = 0; isGentle && first < pixels.tiles.length; first += tilesPerFrame) {
      for (const [tile, bytes] of pixels.tiles.slice(first, first + tilesPerFrame)) board.writeTile(tile, bytes);
      await nextFrame();
    }
    keeper.putBack(isGentle ? { ...pixels, tiles: [] } : pixels);
    chalk.log.fill(strokes);
    keeper.markSaved();
  }

  function holdWhole(strokes: readonly Stroke[] | null) { whole = strokes; if (keeper) keeper.beingLaid = strokes; }

  function lay(strokes: Stroke[]): Promise<void> {
    if (!strokes.length) return Promise.resolve();
    speaker.isMuffled = true;
    chalk.stowTools();
    const held = chalk.heldChalk, isWhole = !whole || whole === strokes;
    if (isWhole) holdWhole(strokes);
    board.forgetSteps();
    return new Promise(done => {
      endLaying = done;
      reading = new Reading(chalk, strokes, false, () => {
        reading = null; speaker.isMuffled = false;
        chalk.freshTools(held); chalk.log.fill(strokes);
        if (isWhole) holdWhole(null);
        endLaying = null; done();
      });
      reading.isInstant = true;
    });
  }

  function layQuickly() {
    const until = performance.now() + layingBudget;
    while (reading?.isInstant && performance.now() < until) { reading.update(step); chalk.update(step); }
  }

  function clearBoard(held = chalk.heldChalk) {
    speaker.hush();
    undone = [];
    reading = null; speaker.isMuffled = false;
    endLaying?.(); endLaying = null; holdWhole(null);
    chalk.freshTools(held); chalk.log.clear(); board.layOut(); board.openSome(Infinity);
    keeper?.startOver(); board.touched.clear();
  }

  function stopReturning() { returning = 0; chalk.isVisiting = false; }
  function lookAtWall() { chalk.view.showWall(stage.slates.reach, canvas.clientHeight < shortScreen); }
  function showBoard() { chalk.view.showBoard(); }
  function visitWall() {
    wroteAt = chalk.log.strokes.length ? chalk.view.centre[0] : 0;
    lookAtWall();
    returning = wallTime; chalk.isVisiting = true;
  }

  const isFree = () => isReady && !isStopped && !reading && !isMoving && !chalk.isWaitingToWrite && !chalk.isHoldingBack;

  function returnWhenSeen(dt: number) {
    if (!returning) return;
    returning = Math.max(0, returning - dt);
    if (!returning) goHome();
  }
  function goHome() {
    stopReturning();
    if (page) return goHomeToPage();
    chalk.isComingHome = true; chalk.view.comeTo([wroteAt, 0]);
  }
  function goHomeToPage() {
    chalk.isComingHome = chalk.view.isWide;
    if (chalk.isComingHome) chalk.view.showBoard(); else chalk.view.isHurried = false;
  }

  async function hangBoard(swapped?: Note): Promise<KeepResult> {
    const strokes = [...chalk.log.strokes], id = (keeper ? keeper.note : letterNote) ?? freshId(), known = notes.get(id);
    if (!strokes.length) { if (known) hang(known); if (keeper) keeper.note = null; return 'empty'; }
    const kept = known?.slot ?? null, free = kept ?? notes.freeSlot, slot = free ?? swapped?.slot ?? null;
    if (slot === null) return 'full';
    const { print, region } = printOf(strokes), note: Note = { id, slot, strokes };
    try { await notes.put(note, free === null ? swapped : undefined); } catch (error) { console.error(error); return 'failed'; }
    unwipe = null;
    if (free !== null) {
      stage.showPrint(slot, print);
      stage.slates.rise(slot, inRoom(region, chalk.view.roll));
      if (keeper) { keeper.note = id; if (!swapped) await formed(slot); }
    }
    if (keeper) { keeper.note = null; clearBoard(); }
    return 'kept';
  }

  async function formed(slot: number) {
    while (stage.slates.isForming(slot) && !isStopped) await nextFrame();
  }

  function nextFrame() { return new Promise(requestAnimationFrame); }
  function pause(seconds: number) { return new Promise<void>(done => { setTimeout(done, seconds * 1000); }); }
  async function whenHome() { while (chalk.isHoldingBack && !isStopped) await nextFrame(); }

  async function takeDown(slot: number) {
    const drawing = drawings.find(each => each.slot === slot);
    if (drawing) return goTo(drawing.page.name);
    await whenHome();
    const note = notes.at(slot);
    if (!note || isMoving || reading) return;
    if (!keeper) return location.assign(location.pathname);
    isMoving = true;
    try {
      chalk.settle();
      input.setEnabled(false);
      const result = await hangBoard(note);
      if (result === 'full') return onFull();
      if (result === 'failed') return;
      stopReturning(); onDraw();
      unwipe = null; undone = [];
      keeper.note = note.id; holdWhole(note.strokes); void keeper.saveWriting();
      chalk.view.show(...boundsOf(opening(note.strokes)), 12, true);
      stage.slates.fall(slot, inRoom(printOf(note.strokes).region, chalk.view.goalRoll));
      while ((stage.slates.isFlying(slot) || chalk.view.isTurning) && !isStopped) await nextFrame();
      await lay(note.strokes);
      stage.slates.melt(slot);
      if (note.slot !== null) return;
      while (stage.slates.isUp(slot) && !isStopped) await nextFrame();
      hang(notes.at(slot)!);
    } finally { isMoving = false; input.setEnabled(true); }
  }

  function loseTurn() {
    leave(); keeper?.stop();
    hasLostTurn = true;
  }
  function takeTurn() { if (hasLostTurn && !document.hidden) location.reload(); }

  async function loadKept(): Promise<Kept | null> {
    try {
      if (keeper) await holdBoard(page ? shelfOf(page) : 'chalk board', loseTurn);
      if (page) { drawings = await drawingsBeside(page); onNext(nextAfter(page, drawings).name); }
      await notes.load();
      const kept = await keeper?.load() ?? null;
      return page && kept ? { ...kept, strokes: withFormerGreen(kept.strokes) } : kept;
    } catch (error) { console.error(error); onUnsaved(); return null; }
  }

  function leave() {
    if (!isReady || isStopped || !keeper) return;
    if (!reading && !isMoving) chalk.settle();
    void keeper.saveWriting();
    if (!reading && !isMoving) void keeper.save();
  }

  function watchDensity() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { resize(); watchDensity(); }, { once: true });
  }

  function resize() {
    if (!isReady || isStopped) return;
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const affordable = Math.max(plainRatio, Math.sqrt(pixelBudget / (width * height)));
    const ratio = Math.min(devicePixelRatio || 1, affordable, sharpness.ceiling);
    const wasUpright = canvas.height > canvas.width;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    chalk.framed(width / height); if (wasUpright !== height > width) { reading?.reframe(); if (page) chalk.view.showBoard(); }
    stage.resize(canvas.width, canvas.height);
    chalk.show(0);
  }

  function easeWhenSlow(elapsed: number) {
    if (sharpness.changes(elapsed, canvas.width / Math.max(1, canvas.clientWidth))) resize();
  }

  function close() { isStopped = true; stopReturning(); input.dispose(); speaker.hush(); }
  function stop(message: string) { close(); void keeper?.saveWriting(); onTrouble(message); }

  function mayReopen() {
    try {
      const now = Date.now(), wasReopened = now - Number(sessionStorage.getItem(reopenedKey)) < reopenGap;
      sessionStorage.setItem(reopenedKey, String(now));
      return !wasReopened;
    } catch { return false; }
  }
  function reopen() {
    if (isReady && !reading && !isMoving) chalk.settle();
    if (!mayReopen()) return stop('The graphics were interrupted.');
    close();
    void Promise.resolve(isReady ? keeper?.saveWriting() : null).then(() => {
      if (!document.hidden) return location.reload();
      document.addEventListener('visibilitychange', () => location.reload(), { once: true });
    });
  }

  function isActive() { return !!reading || isMoving || returning > 0 || !!keeper?.hasUnsaved || chalk.isBusy || chalk.view.isTurning; }
  function skipsFrame(elapsed: number) {
    const { view } = chalk, seen = view.roll + view.centre[0] * 7 + view.height * 13;
    if (seen !== lastSeen) restingFor = 0;
    lastSeen = seen;
    restingFor = isActive() ? 0 : restingFor + Math.min(elapsed, slowest);
    isOddFrame = !isOddFrame;
    return restingFor > settledAfter && (isOddFrame || calmer.matches);
  }

  function play(dt: number, elapsed: number) {
    if (reading?.isInstant) layQuickly();
    else { input.advance(dt); for (let left = reading?.steps ?? 1; left > 0; left--) { reading?.update(dt); chalk.update(dt); } if (restingFor < settledAfter) easeWhenSlow(elapsed); else sharpness.pause(); }
    returnWhenSeen(dt);
    if (!isPictureHeld) chalk.show(dt);
    tellUndoable(); tellNotes(); tellFar();
    keeper?.update(dt, chalk.isBusy || !!reading);
  }

  function given() { return keeper ? notes.get(keeper.note)?.strokes.length ?? 0 : letterStrokes; }
  function hasOwnStrokes() { return chalk.log.strokes.length > given(); }

  function tellUndoable() {
    const isNow = !reading && !isMoving && !chalk.isWaitingToWrite && (hasOwnStrokes() || (!chalk.log.strokes.length && !!unwipe));
    if (isNow !== isUndoable) onUndoable(isUndoable = isNow);
  }

  function tellNotes() {
    if (isCrossing) return;
    const slots = (page ? drawings : notes.hung).flatMap(({ slot }) => slot !== null && stage.slates.isUp(slot) ? [slot] : []);
    if (!page) slots.sort((a, b) => a - b);
    if (lastNotes === String(slots)) return;
    lastNotes = String(slots);
    onNotes(slots.map((slot, index) => ({ slot, name: drawings.find(each => each.slot === slot)?.page.name ?? `Note ${index + 1}` })));
  }

  function tellFar() {
    if (!isCrossing && isFar !== chalk.view.isWide) onFar(isFar = chalk.view.isWide);
  }

  function rowsOf(spot: [Pair, Pair], isFirst: boolean, isLast: boolean): Pair {
    let rows: Pair = [0, canvas.height];
    const rowAt = (glass: number) => Math.round((1 - glass) / 2 * canvas.height);
    chalk.view.framing(...spot, (top, bottom) => { rows = [isFirst ? 0 : rowAt(top), isLast ? canvas.height : rowAt(bottom)]; });
    return rows;
  }

  function pictureOf(windows?: [Pair, Pair][]): Promise<Blob | null> {
    const sheet = document.createElement('canvas'), ink = sheet.getContext('2d')!;
    const rows = windows?.map((spot, index) => rowsOf(spot, !index, index === windows.length - 1)) ?? [[0, canvas.height]];
    const start = (index: number) => rows.slice(0, index).reduce((sum, [from, to]) => sum + to - from, 0);
    sheet.width = canvas.width; sheet.height = start(rows.length);
    const expose = (index: number) => {
      const [from, to] = rows[index];
      chalk.showTidy();
      ink.drawImage(canvas, 0, from, canvas.width, to - from, 0, start(index), canvas.width, to - from);
    };
    if (windows) windows.forEach((spot, index) => chalk.view.framing(...spot, () => expose(index))); else expose(0);
    chalk.show(0);
    return new Promise(resolve => sheet.toBlob(resolve, 'image/png'));
  }

  async function seeAgain(spot: [Pair, Pair]) {
    isMoving = true;
    chalk.view.reveal(...spot);
    while (chalk.view.isTurning && !isStopped) await nextFrame();
    isMoving = false;
  }

  function fadeFrom() {
    if (calmer.matches) return;
    const still = document.createElement('canvas');
    still.width = canvas.width; still.height = canvas.height; still.className = 'still'; still.ariaHidden = 'true';
    chalk.show(0);
    still.getContext('2d')!.drawImage(canvas, 0, 0);
    canvas.after(still);
    return () => { still.addEventListener('transitionend', () => still.remove()); setTimeout(() => still.remove(), 600); requestAnimationFrame(() => still.classList.add('is-gone')); };
  }

  async function rebuild(strokes: Stroke[], held = chalk.chosen) {
    const note = keeper?.note ?? null, fade = fadeFrom();
    isPictureHeld = true;
    clearBoard();
    holdWhole(strokes);
    if (keeper) { keeper.note = note; void keeper.saveWriting(); }
    await lay(strokes);
    chalk.choose(held);
    isPictureHeld = false;
    fade?.();
  }

  function layNext(stroke: Stroke): Promise<void> {
    const held = chalk.chosen, strokes = [...chalk.log.strokes, stroke];
    speaker.isMuffled = true;
    chalk.stowTools();
    holdWhole(strokes);
    board.beginStep();
    return new Promise(done => {
      endLaying = done;
      reading = new Reading(chalk, [stroke], false, () => {
        reading = null; speaker.isMuffled = false;
        chalk.freshTools(); chalk.choose(held); chalk.log.fill(strokes);
        holdWhole(null); endLaying = null; done();
      });
      reading.isInstant = true;
    });
  }

  function tick(now: number) {
    if (isStopped) return;
    const elapsed = last ? (now - last) / 1000 : step;
    if (isReady && skipsFrame(elapsed)) { requestAnimationFrame(tick); return; }
    last = now;
    try { if (isReady) play(Math.min(elapsed, slowest), elapsed); else prepare(); }
    catch (error) { stop(error instanceof Error ? error.message : 'Chalk stopped.'); return; }
    requestAnimationFrame(tick);
  }

  canvas.addEventListener('pointerdown', hurry, { capture: true });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); if (!isStopped) reopen(); });
  calmer.addEventListener('change', () => chalk.calm(calmer.matches));
  new ResizeObserver(resize).observe(canvas);
  chalk.calm(calmer.matches);
  chalk.wrote = () => { hasOwnWriting = true; undone = []; onDraw(); };
  chalk.goHome = goHome;
  chalk.slateTapped = slot => void takeDown(slot);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  window.addEventListener('pagehide', leave);
  window.addEventListener('blur', () => { if (isReady && !isStopped) void keeper?.saveWriting(); });
  for (const waking of ['pointerdown', 'keydown', 'click']) document.addEventListener(waking, () => { restingFor = 0; }, { capture: true });
  watchDensity();
  document.addEventListener('visibilitychange', takeTurn);
  window.addEventListener('focus', takeTurn);
  void loadKept().then(board => { found = { board }; });
  requestAnimationFrame(tick);

  return {
    get strokes() { return reading?.movesView ? reading.strokes : whole ?? chalk.log.strokes; },

    get holdsLetter() { return letterStrokes > 0 && !reading?.movesView; },

    async replay(letter) {
      await whenHome();
      if (!isReady || isStopped || chalk.isWaitingToWrite || !letter.length) return null;
      input.clear(); chalk.settle();
      const held = chalk.heldChalk, givenBefore = letterStrokes, written = hasOwnWriting ? [...whole ?? chalk.log.strokes] : null;
      if (written) letterNote = freshId();
      hasOwnWriting = false; letterStrokes = letter.length;
      if (chalk.log.strokes.length || reading) clearBoard();
      reading = new Reading(chalk, letter, true, () => { reading = null; chalk.pick(chalk.heldChalk); });
      return written && (() => { clearBoard(held); hasOwnWriting = true; letterStrokes = givenBefore; void lay(written); onAmended(); });
    },

    async wipe() {
      const isNextPage = chalk.turnPage();
      await whenHome();
      if (!isFree()) { if (isNextPage) chalk.endPage(); return false; }
      if (!isNextPage) input.clear();
      chalk.isCovered = true;
      chalk.settle(); stopReturning(); undone = [];
      const strokes = [...chalk.log.strokes], wasWiped = board.isWiped, note = notes.get(keeper?.note ?? null), held = chalk.heldChalk;
      holdWhole(strokes);
      chalk.view.stopGlide(); chalk.view.isStill = true;
      chalk.firmness = 2.6; chalk.isWaitingToWrite = true;
      const { seen, hidden, fringe } = sweepsOver(chalk.view, strokes);
      if (calmer.matches) await lay([seen]);
      else await new Promise<void>(done => { reading = new Reading(chalk, [seen], false, () => { reading = null; done(); }); });
      chalk.firmness = 2.6;
      await lay(hidden);
      chalk.firmness = faintWipe;
      await lay(fringe);
      chalk.firmness = 1;
      chalk.choose(held);
      chalk.log.clear(); board.forgetSteps(); holdWhole(null);
      chalk.view.isStill = false; board.isWiped = true;
      if (keeper) { keeper.note = null; void keeper.saveWriting(); }
      chalk.isWaitingToWrite = false; chalk.endPage();
      if (note) await notes.remove(note).catch(() => {});
      if (!strokes.length) return false;
      unwipe = () => {
        if (note) void notes.put(note).catch(() => {});
        if (keeper) keeper.note = note?.id ?? null;
        board.isWiped = wasWiped;
        void rebuild(strokes);
      };
      return true;
    },

    async undo() {
      await whenHome();
      if (!isFree()) return;
      input.clear(); chalk.settle();
      const { strokes } = chalk.log;
      if (hasOwnStrokes()) {
        const spot = boundsOf(strokes.slice(-1)), count = strokes.length;
        if (!chalk.view.sees(...spot)) await seeAgain(spot);
        if (chalk.isBusy || chalk.log.strokes.length !== count) return;
        const later = [...undone, strokes[count - 1]];
        if (!chalk.undo()) void rebuild(strokes.slice(0, -1));
        undone = later;
        onAmended();
        return;
      }
      if (strokes.length) return;
      const restore = unwipe;
      unwipe = null;
      restore?.();
    },

    async redo() {
      await whenHome();
      const stroke = undone.at(-1);
      if (!stroke || !isFree()) return false;
      input.clear(); chalk.settle();
      const later = undone.slice(0, -1), spot = boundsOf([stroke]), count = chalk.log.strokes.length;
      if (!chalk.view.sees(...spot)) await seeAgain(spot);
      if (chalk.isBusy || chalk.log.strokes.length !== count) return false;
      await layNext(stroke);
      undone = later;
      onAmended();
      return true;
    },

    async keep() {
      const isNextPage = chalk.turnPage();
      await whenHome();
      if (isReady && !isStopped && reading?.movesView) await rebuild([...reading.strokes], chalk.heldChalk);
      if (!isFree()) { if (isNextPage) chalk.endPage(); return 'busy'; }
      if (!isNextPage) input.clear();
      chalk.settle(); isMoving = chalk.isCovered = true;
      try {
        const result = await hangBoard();
        if (result === 'kept' && !chalk.hasHeldStrokes) visitWall();
        if (result === 'full') lookAtWall();
        if (result === 'empty') { if (chalk.view.isWide) chalk.view.showBoard(); else lookAtWall(); }
        return result;
      } finally { isMoving = false; chalk.endPage(); }
    },

    get isFar() { return chalk.view.isWide; },
    get isAtStart() { return !hasOwnStrokes(); },
    lookAt(strokes) { chalk.view.show(...boundsOf(opening(strokes)), 12); },
    comeBack() { if (isFree() && chalk.view.isWide) { stopReturning(); showBoard(); } },
    lookAtWall() { if (isFree()) { stopReturning(); lookAtWall(); } },
    open(slot) { void takeDown(slot); },
    goTo,

    picture() {
      if (!isReady || isStopped) return Promise.resolve(null);
      if (page) return pictureOf([[page.low, page.high]]);
      const { strokes } = chalk.log, isAllSeen = !strokes.length || chalk.view.sees(...boundsOf(strokes), true);
      return pictureOf(isAllSeen ? undefined : windowsOver(strokes));
    },
  };
}
