import type { Chalk } from './chalk';
import type { Pair } from './layout';

const wheelReach = 0.9, penMemory = 8000, cursorPace = 1.15, keyboardFinger = -1, palmSize = 60, eraserEnd = 5, rightButton = 2, middleButton = 1, biggestNotch = 1.2, passSlack = 6, midWord = 600, letterWide = 64, clickLag = 400, nearButton = 18, edgeWide = 22, parkedAfter = 300, tapWithin = 280, tapSlack = 8, thumbRests = 700;
const steers: Readonly<Record<string, Pair>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

interface Touching { from: PointerEvent; isStill: boolean }
export interface ChalkInput { advance(dt: number): void; clear(): void; setEnabled(isEnabled: boolean): void; dispose(): void }

const cursors = { press: 'pointer', pull: 'grab', held: 'grabbing', write: 'crosshair' } as const;

export function bindChalkInput(canvas: HTMLCanvasElement, cursor: HTMLElement, chalk: Chalk, over: HTMLElement, onActive: (isActive: boolean) => void, onFingersTapped: (fingers: number) => void): ChalkInput {
  const pointers = new Set<number>(), held = new Set<string>(), listening = new AbortController(), { signal } = listening;
  let isEnabled = true, isDrawing = false, spot: Pair = [0, 0.1], pen: number | null = null, lastPen = -Infinity, resting: PointerEvent | null = null;
  let pressed: PointerEvent | null = null, lifted: PointerEvent | null = null, passing: number | null = null, passedAt = -Infinity;
  let isSpaceHeld = false;
  const touching = new Map<number, Touching>();
  let mostTouching = 0, touchedAt = 0;

  const glassAt = (clientX: number, clientY: number): Pair => {
    const { left, top, width, height } = canvas.getBoundingClientRect(), half = Math.max(1, height / 2);
    return [(clientX - left - width / 2) / half, (top + height / 2 - clientY) / half];
  };
  const finger = (event: PointerEvent) => ({
    glass: glassAt(event.clientX, event.clientY),
    contact: Math.max(event.width, event.height) / 2,
    pencil: event.pointerType === 'pen' ? event.pressure : null,
    isPrecise: event.pointerType !== 'touch',
    isPulling: event.pointerType === 'mouse' && (isSpaceHeld || event.button === middleButton),
    isRubbing: isTurned(event),
  });
  const isTurned = ({ pointerType, button }: PointerEvent) => pointerType === 'pen' ? button === eraserEnd : pointerType === 'mouse' && button === rightButton;
  function tell() {
    const isActive = pointers.size > 0 || isDrawing;
    over.classList.toggle('is-quiet', isActive && !chalk.isTravelling);
    onActive(isActive);
  }

  function showCursor(isShown: boolean) {
    cursor.hidden = !isShown;
    const { width, height } = canvas.getBoundingClientRect();
    cursor.style.left = `${50 + spot[0] * height / width * 50}%`; cursor.style.top = `${50 - spot[1] * 50}%`;
    cursor.classList.toggle('is-active', isDrawing);
  }
  function lower() {
    if (isDrawing || pointers.size) return;
    isDrawing = true;
    chalk.began(keyboardFinger, { glass: spot, contact: 1, pencil: null, isPrecise: true });
    tell(); showCursor(true);
  }
  function raise() {
    if (!isDrawing) return;
    isDrawing = false; chalk.ended(keyboardFinger);
    tell(); showCursor(!cursor.hidden);
  }
  function release(event: PointerEvent) {
    if (resting?.pointerId === event.pointerId) resting = null;
    if (pen === event.pointerId) { pen = null; lastPen = event.timeStamp; }
    if (!pointers.delete(event.pointerId)) return;
    lifted = event;
    if (passing === event.pointerId) { passing = null; passedAt = event.timeStamp; }
    chalk.ended(event.pointerId);
    tell();
  }
  function press(event: PointerEvent) {
    canvas.setPointerCapture(event.pointerId);
    pointers.add(event.pointerId);
    chalk.began(event.pointerId, finger(event));
  }
  function allowsTouch(event: PointerEvent) {
    if (pen !== null) return false;
    if (event.timeStamp - lastPen > penMemory || pointers.size) return true;
    if (Math.max(event.width, event.height) > palmSize) return false;
    if (!resting) { resting = event; return chalk.isOnLedge(finger(event).glass); }
    const first = resting;
    resting = null;
    if (!pointers.has(first.pointerId)) press(first);
    return true;
  }
  function clear() {
    if (passing !== null) { passing = null; passedAt = performance.now(); }
    pointers.clear(); pressed = null; pen = null; resting = null; held.clear(); isDrawing = isSpaceHeld = false; 
    chalk.letGo(); showCursor(false); tell();
  }

  function isParked({ from, isStill }: Touching, now: number, after: number) {
    return isStill && now - from.timeStamp > after && Math.min(from.clientX, canvas.clientWidth - from.clientX) < edgeWide;
  }
  function forget(id: number) {
    touching.delete(id);
    if (pointers.size === 1 && pointers.delete(id)) { chalk.abandon(); tell(); }
  }
  function land(event: PointerEvent) {
    const isPulling = event.pointerType === 'mouse' && event.button === middleButton;
    if (isPulling) event.preventDefault();
    if (!isEnabled || (event.button !== 0 && !isTurned(event) && !isPulling)) return;
    if (pointers.size >= 2) return;
    if (event.pointerType === 'touch' && !allowsTouch(event)) return;
    if (event.pointerType === 'pen') { pen = event.pointerId; resting = null; if (pointers.size) { pointers.clear(); chalk.abandon(); } }
    raise(); showCursor(false);
    canvas.classList.add('is-pointer-focused'); canvas.focus({ preventScroll: true });
    press(event);
    tell();
  }

  const far = (from: PointerEvent, to: PointerEvent) => Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY);
  function passThrough(event: PointerEvent) { pressed = null; land(event); if (pointers.has(event.pointerId)) passing = event.pointerId; }
  const isMidWord = (event: PointerEvent) => !!lifted && event.timeStamp - lifted.timeStamp < midWord && far(lifted, event) < letterWide;
  const isBesideButton = ({ clientX, clientY }: PointerEvent) => [...over.children].some(button => {
    const { left, right, top, bottom } = button.getBoundingClientRect();
    return right > left && clientX > left - nearButton && clientX < right + nearButton && clientY > top - nearButton && clientY < bottom + nearButton;
  });
  over.addEventListener('pointerdown', event => {
    if (event.button || pointers.size) return;
    if (isMidWord(event)) passThrough(event); else pressed = event;
  }, { signal });
  for (const surface of [over, canvas]) {
    surface.addEventListener('pointermove', event => {
      if (pressed?.pointerId !== event.pointerId || !event.buttons || far(pressed, event) < passSlack) return;
      passThrough(pressed);
      if (pointers.has(event.pointerId)) chalk.moved(event.pointerId, finger(event));
    }, { signal });
    for (const name of ['pointerup', 'pointercancel'] as const) surface.addEventListener(name, () => { pressed = null; }, { signal });
  }
  const isPalm = (event: PointerEvent) => pen !== null || event.timeStamp - lastPen < penMemory || Math.max(event.width, event.height) > palmSize;
  function noteTouch(event: PointerEvent) {
    if (event.pointerType !== 'touch') return;
    if (isPalm(event)) { mostTouching = -Infinity; return; }
    for (const [id, touch] of touching) if (isParked(touch, event.timeStamp, parkedAfter)) forget(id);
    if (!touching.size) { mostTouching = 0; touchedAt = event.timeStamp; }
    touching.set(event.pointerId, { from: event, isStill: true });
    mostTouching = Math.max(mostTouching, touching.size);
  }
  function noteLift(event: PointerEvent, isCancelled: boolean) {
    const touch = touching.get(event.pointerId);
    if (!touch) return;
    if (isParked(touch, event.timeStamp, thumbRests)) return forget(event.pointerId);
    if (!touch.isStill || isCancelled) mostTouching = -Infinity;
    touching.delete(event.pointerId);
    if (!touching.size && mostTouching > 1 && event.timeStamp - touchedAt < tapWithin) onFingersTapped(mostTouching);
  }
  canvas.addEventListener('pointerdown', noteTouch, { signal, capture: true });
  canvas.addEventListener('pointermove', event => { const touch = touching.get(event.pointerId); if (touch && far(touch.from, event) > tapSlack) touch.isStill = false; }, { signal, capture: true });
  canvas.addEventListener('pointerup', event => noteLift(event, false), { signal });
  canvas.addEventListener('pointercancel', event => noteLift(event, true), { signal });
  over.addEventListener('click', event => {
    if (event.detail && (passing !== null || event.timeStamp - passedAt < clickLag)) { event.stopPropagation(); event.preventDefault(); }
  }, { signal, capture: true });

  canvas.addEventListener('pointerdown', event => {
    if (pressed?.target === canvas && event.pointerType === 'touch') passThrough(pressed);
    if (event.pointerType === 'touch' && !pointers.size && isBesideButton(event) && !isMidWord(event)) pressed = event; else land(event);
  }, { signal });
  canvas.addEventListener('pointerleave', () => chalk.hover(null), { signal });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && !isDrawing && !cursor.hidden && (event.movementX || event.movementY)) showCursor(false);
    if (event.pointerType === 'mouse') canvas.style.cursor = cursors[pointers.size && chalk.isTravelling ? 'held' : pointers.size ? 'write' : isSpaceHeld ? 'pull' : chalk.feelAt(glassAt(event.clientX, event.clientY))];
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType !== 'touch' && isEnabled) { chalk.hover(glassAt(event.clientX, event.clientY)); tell(); }
      return;
    }
    const steps = event.getCoalescedEvents?.() ?? [];
    for (const step of steps.length ? steps : [event]) chalk.moved(event.pointerId, finger(step));
  }, { signal });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(name, release, { signal });
  canvas.addEventListener('contextmenu', event => event.preventDefault(), { signal });
  canvas.addEventListener('touchstart', event => event.preventDefault(), { signal, passive: false });

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (!isEnabled) return;
    const step = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 320 : 1, half = Math.max(1, canvas.clientHeight / 2);
    if (event.ctrlKey || event.metaKey) chalk.view.zoomAt(glassAt(event.clientX, event.clientY), Math.min(biggestNotch, Math.max(1 / biggestNotch, Math.exp(event.deltaY * step * 0.012))));
    else chalk.view.slide((event.shiftKey ? event.deltaX || event.deltaY : event.deltaX) * step / half, event.shiftKey ? 0 : -event.deltaY * step * wheelReach / half);
  }, { signal, passive: false });

  window.addEventListener('keydown', event => {
    if (!isEnabled || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target !== canvas && event.target !== document.body && (event.key === ' ' || event.key === 'Enter')) return;
    const tool = '123456'.indexOf(event.key);
    if (steers[event.key]) held.add(event.key);
    else if (event.key === ' ' && cursor.hidden) { event.preventDefault(); if (!isSpaceHeld && !pointers.size) canvas.style.cursor = cursors.pull; isSpaceHeld = true; return; }
    else if (event.key === ' ') lower();
    else if (event.key === 'PageDown') chalk.view.rollBy(-1);
    else if (event.key === 'PageUp') chalk.view.rollBy(1);
    else if (event.key === '+' || event.key === '=') chalk.view.zoomAt([0, 0], 1 / 1.2);
    else if (event.key === '-') chalk.view.zoomAt([0, 0], 1.2);
    else if (tool >= 0 && event.key.length === 1) chalk.pick(tool);
    else if (event.key === 'e') chalk.swapEraser();
    else return;
    event.preventDefault();
    if (!steers[event.key] && event.key !== ' ') return;
    if (document.activeElement !== canvas) canvas.focus({ preventScroll: true });
    canvas.classList.remove('is-pointer-focused');
    showCursor(true);
  }, { signal });
  window.addEventListener('keyup', event => {
    held.delete(event.key);
    if (event.key !== ' ') return;
    if (isSpaceHeld) canvas.style.cursor = '';
    isSpaceHeld = false; raise();
  }, { signal });
  canvas.addEventListener('focus', () => { if (canvas.matches(':focus-visible') && !canvas.classList.contains('is-pointer-focused')) showCursor(true); }, { signal });
  canvas.addEventListener('blur', () => { held.clear(); raise(); showCursor(false); canvas.classList.remove('is-pointer-focused'); }, { signal });
  window.addEventListener('blur', clear, { signal });

  return {
    advance(dt) {
      if (!held.size) return;
      const reach = canvas.clientWidth / Math.max(1, canvas.clientHeight), past: Pair = [0, 0];
      for (const key of held) {
        const [x, y] = steers[key], next: Pair = [spot[0] + x * cursorPace * dt, spot[1] + y * cursorPace * dt];
        spot = [Math.min(reach * 0.9, Math.max(-reach * 0.9, next[0])), Math.min(0.9, Math.max(-0.9, next[1]))];
        past[0] += next[0] - spot[0]; past[1] += next[1] - spot[1];
      }
      if (isDrawing) chalk.moved(keyboardFinger, { glass: spot, contact: 1, pencil: null, isPrecise: true });
      else if (past[0] || past[1]) chalk.view.slide(...past);
      showCursor(true);
    },
    clear,
    setEnabled(value) { isEnabled = value; if (!value) clear(); },
    dispose() { listening.abort(); },
  };
}
