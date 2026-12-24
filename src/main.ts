import { openClassroom, type Classroom, type Hung } from './classroom';
import { crossingInto, lookOf } from './crossing';
import { shelfOf } from './drawings';
import type { Stroke } from './chalk/strokes';
import { nameOf } from './chalk/makes';
import { pages } from './chalk/pages';
import { hasLetter, keepAnswer, linkTo, openLetter } from './letter';
import { Notice } from './notice';
import { keepForOffline } from './offline';
import { Speaker } from './speaker';
import { useShelf } from './storage';

const soundKey = 'chalk-sound', pageKey = 'chalk-page', undoHeldFor = 450, undoEvery = 130, answerEvery = 1200;
const part = <Kind extends HTMLElement>(id: string) => document.getElementById(id) as Kind;
const canvas = part<HTMLCanvasElement>('board'), sound = part<HTMLButtonElement>('sound'), trouble = part('trouble');

function remembered() { try { return localStorage.getItem(soundKey) !== 'off'; } catch { return true; } }
function remember(isOn: boolean) { try { localStorage.setItem(soundKey, isOn ? 'on' : 'off'); } catch { return; } }

function showTrouble(label: string) {
  for (const other of document.body.children) if (other !== trouble) (other as HTMLElement).inert = true;
  trouble.hidden = false;
  trouble.querySelector('p')!.textContent = label;
  trouble.focus();
}

function hasStopped(message: string) {
  console.error(message);
  showTrouble('Chalk stopped');
}

function hasNotStarted(error: unknown) {
  console.error(error);
  showTrouble(canvas.getContext('webgl2') ? 'Chalk stopped' : 'Needs WebGL 2');
}

const page = pages.find(({ name }) => location.hash === `#${name}`) ?? null, crossing = page && crossingInto(page.name), nav = document.querySelector('nav')!, wall = part<HTMLButtonElement>('wall');
const titled = (name: string) => name[0].toUpperCase() + name.slice(1);

function lastPage() { try { return pages.find(({ name }) => name === localStorage.getItem(pageKey)) ?? pages[0]; } catch { return pages[0]; } }

function linkPages() {
  const color = part<HTMLAnchorElement>('color');
  color.href = `#${lastPage().name}`; color.hidden = hasLetter() || !!page;
  wall.hidden = hasLetter(); nav.classList.toggle('is-page', !!page);
  if (!page) return;
  const next = part<HTMLAnchorElement>('next');
  next.href = `#${pages[(pages.indexOf(page) + 1) % pages.length].name}`;
  next.hidden = part('mine').hidden = false;
  part('keep').hidden = part('share').hidden = true; part('notes').ariaLabel = 'Drawings';
  canvas.ariaLabel = `Blackboard, ${page.name}`;
  useShelf(shelfOf(page));
  try { localStorage.setItem(pageKey, page.name); } catch { return; }
}

function bindSound(speaker: Speaker, isOn: boolean) {
  sound.ariaPressed = String(isOn);
  sound.addEventListener('click', () => {
    const isNowOn = sound.ariaPressed !== 'true';
    sound.ariaPressed = String(isNowOn);
    speaker.setEnabled(isNowOn); remember(isNowOn);
  });
}

async function savePicture(classroom: Classroom) {
  const picture = await classroom.picture();
  if (!picture) return;
  const link = document.createElement('a'), address = URL.createObjectURL(picture);
  link.href = address; link.download = 'chalk.png'; link.click();
  tell('Picture saved');
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

async function copyPicture(classroom: Classroom) {
  if (!classroom.strokes.length) return sayNothingWritten();
  const picture = classroom.picture().then(blob => { if (!blob) throw new Error('There is no picture.'); return blob; });
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]); notice.say('Picture copied'); }
  catch { notice.say('Could not copy the picture'); }
}

function tell(words: string) {
  const said = part('said');
  said.textContent = '';
  requestAnimationFrame(() => { said.textContent = words; });
}

function listNotes(classroom: Classroom, hung: readonly Hung[]) {
  part('notes').replaceChildren(...hung.map(({ slot, name }) => {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = titled(name);
    button.addEventListener('focus', () => { if (button.matches(':focus-visible')) classroom.lookAtWall(); });
    button.addEventListener('click', () => { classroom.open(slot); canvas.focus({ preventScroll: true }); });
    return button;
  }));
}

const notice = new Notice(part('notice'), canvas);

async function copyLink(link: Promise<string>) {
  const text = link.then(address => new Blob([address], { type: 'text/plain' }));
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })]); }
  catch { if (!copiedBySelection(await link)) throw new Error('Copying was refused.'); }
}

function copiedBySelection(text: string) {
  const field = document.createElement('textarea');
  field.value = text; field.className = 'unseen'; field.readOnly = true;
  document.body.append(field); field.select();
  const isCopied = document.execCommand('copy');
  field.remove();
  return isCopied;
}

function sayNothingWritten() { if (!notice.isOffering) notice.say('Nothing written yet'); }

async function share(strokes: readonly Stroke[]) {
  if (!strokes.length) return sayNothingWritten();
  let isTooLong = false;
  const link = linkTo(strokes).then(address => {
    isTooLong = !address;
    if (!address) throw new Error('The letter is too long for a link.');
    return address;
  });
  try {
    if (matchMedia('(pointer: coarse)').matches && navigator.share) return await navigator.share({ url: await link });
    await copyLink(link);
    notice.say('Link copied');
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    notice.say(isTooLong ? 'Too much for one link' : 'Could not copy the link');
  }
}

async function receivedLetter(): Promise<Stroke[] | null> {
  if (!hasLetter()) return null;
  try { const letter = await openLetter(); if (letter.length) return letter; throw new Error('The letter is empty.'); } catch { notice.say('This link is broken'); return null; }
}

function offerToPlay(classroom: Classroom, letter: readonly Stroke[]) {
  const play = part<HTMLButtonElement>('play'), again = part('again'), start = async () => { play.classList.add('is-gone'); play.disabled = true; again.hidden = part('keep').hidden = false; const undo = await classroom.replay(letter); if (undo) notice.offerUndo('Cleared', undo); };
  classroom.lookAt(letter);
  part('mine').hidden = play.hidden = false;
  play.addEventListener('click', () => { void start(); canvas.focus({ preventScroll: true }); });
  again.addEventListener('click', () => void start());
  play.focus();
}

async function wipe(classroom: Classroom) {
  if (notice.isOffering && !classroom.strokes.length) return;
  notice.close();
  if (await classroom.wipe()) tell('Wiped');
}

function undo(classroom: Classroom) {
  if (notice.isOffering) notice.close();
  void classroom.undo().then(() => tell('Undone'));
}

function bindUndo(classroom: Classroom) {
  const button = part<HTMLButtonElement>('undo');
  let repeating = 0, hasRepeated = false;
  button.addEventListener('pointerdown', event => {
    if (event.button) return;
    hasRepeated = false; clearTimeout(repeating);
    const again = () => { if (classroom.isAtStart) return; hasRepeated = true; undo(classroom); repeating = window.setTimeout(again, undoEvery); };
    repeating = window.setTimeout(again, undoHeldFor);
  });
  for (const ending of ['pointerup', 'pointercancel', 'contextmenu', 'blur']) window.addEventListener(ending, () => clearTimeout(repeating));
  for (const leaving of ['pointerleave', 'lostpointercapture']) button.addEventListener(leaving, () => clearTimeout(repeating));
  button.addEventListener('click', event => { if (!hasRepeated || !event.detail) undo(classroom); hasRepeated = false; });
}

let hasAskedToPersist = false;

function askToPersist() {
  if (hasAskedToPersist) return;
  hasAskedToPersist = true;
  void navigator.storage?.persist?.().catch(() => {});
}

async function keep(classroom: Classroom) {
  const result = await classroom.keep();
  if (result === 'busy') return;
  if (result === 'empty') return;
  if (result !== 'kept') return notice.say(keepNotices[result]);
  notice.close(); tell('Kept'); askToPersist();
}

const keepNotices = { full: 'The wall is full', failed: 'Could not keep this' };

async function open() {
  const letter = await receivedLetter(), isSoundOn = remembered(), speaker = new Speaker(isSoundOn);
  if (letter) part('wipe').hidden = part('keep').hidden = true;
  const classroom = openClassroom({
    canvas, cursor: part('cursor'), buttons: nav, speaker, isOwn: !letter, page, crossing, onTrouble: hasStopped, onDraw: () => { notice.close(); if (letter) answered(); }, onAmended: () => { if (letter) answered(); }, onFull: () => notice.say(keepNotices.full), onUnsaved: () => notice.say('Not saving'),
    onUndoable: isUndoable => { part<HTMLButtonElement>('undo').disabled = !isUndoable; },
    onFingersTapped: fingers => { if (fingers === 2) undo(classroom); else if (fingers === 3) redo(); },
    onChoose: tool => tell(nameOf(tool)), onNotes: hung => listNotes(classroom, hung), onNext: name => { part<HTMLAnchorElement>('next').href = `#${name}`; }, onFar: isFar => { wall.textContent = isFar ? 'Board' : 'Room'; },
    onOpen: () => { canvas.classList.add('is-open'); if (letter) offerToPlay(classroom, letter); if (page && crossing) { tell(titled(page.name)); putAwayLook(); } },
  });
  let saving = 0;
  function answered() {
    if (!saving) saving = window.setTimeout(() => { saving = 0; if (classroom.holdsLetter) void keepAnswer(classroom.strokes).catch(() => {}); }, answerEvery);
  }
  bindSound(speaker, isSoundOn);
  part('share').addEventListener('click', () => void share(classroom.strokes.length ? classroom.strokes : letter ?? []));
  part('save').addEventListener('click', () => void savePicture(classroom));
  nav.addEventListener('click', event => { if (event.detail) canvas.focus({ preventScroll: true }); });
  bindUndo(classroom); bindWall(classroom); bindNext(classroom);
  function redo() { void classroom.redo().then(isRedone => { if (isRedone) tell('Redone'); }); }
  const shortcuts: Readonly<Record<string, () => void>> = {
    z: () => undo(classroom), 'shift z': redo, y: redo,
    s: () => void savePicture(classroom), c: () => void copyPicture(classroom),
  };
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') { notice.close(); return classroom.comeBack(); }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const act = shortcuts[`${event.shiftKey ? 'shift ' : ''}${event.key.toLowerCase()}`];
    if (!act) return;
    event.preventDefault(); act();
  });
  part('wipe').addEventListener('click', () => void wipe(classroom));
  part('keep').addEventListener('click', () => void keep(classroom));
}

function bindWall(classroom: Classroom) {
  wall.addEventListener('click', () => { if (classroom.isFar) classroom.comeBack(); else classroom.lookAtWall(); });
}

function bindNext(classroom: Classroom) {
  part<HTMLAnchorElement>('next').addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void classroom.goTo((event.currentTarget as HTMLAnchorElement).hash.slice(1));
  });
}

function showLook() {
  if (!crossing) return Promise.resolve();
  const { look, sharpened } = lookOf(crossing);
  look.id = 'look'; look.className = 'still'; look.ariaHidden = 'true';
  canvas.classList.add('is-arriving'); canvas.before(look);
  return sharpened.catch(() => {});
}

function putAwayLook() {
  const look = document.getElementById('look');
  canvas.addEventListener('transitionend', () => look?.remove(), { once: true });
  setTimeout(() => look?.remove(), 600);
}

trouble.querySelector('button')!.addEventListener('click', () => location.reload());
window.addEventListener('hashchange', () => location.reload());
linkPages();
nav.hidden = false;
showLook().then(open).catch(hasNotStarted);
keepForOffline();
