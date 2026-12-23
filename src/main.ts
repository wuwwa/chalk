import { openClassroom, type Classroom } from './classroom';
import { Speaker } from './speaker';

const soundKey = 'chalk-sound';
const part = <Kind extends HTMLElement>(id: string) => document.getElementById(id) as Kind;
const canvas = part<HTMLCanvasElement>('board'), sound = part<HTMLButtonElement>('sound'), trouble = part('trouble');

function remembered() { try { return localStorage.getItem(soundKey) !== 'off'; } catch { return true; } }
function remember(isOn: boolean) { try { localStorage.setItem(soundKey, isOn ? 'on' : 'off'); } catch { return; } }

function showTrouble(message: string) {
  trouble.querySelector('p')!.textContent = message;
  trouble.hidden = false;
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
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

trouble.querySelector('button')!.addEventListener('click', () => location.reload());

try {
  const isSoundOn = remembered(), speaker = new Speaker(isSoundOn);
  const classroom = openClassroom({ canvas, cursor: part('cursor'), speaker, onOpen: () => canvas.classList.add('is-open'), onTrouble: showTrouble });
  bindSound(speaker, isSoundOn);
  part('save').addEventListener('click', () => void savePicture(classroom));
  part('again').addEventListener('click', () => classroom.startAgain());
} catch (error) {
  showTrouble(error instanceof Error ? error.message : 'Chalk could not start.');
}
