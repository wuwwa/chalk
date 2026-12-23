import { ChalkBoard } from './chalk/board';
import { Chalk } from './chalk/chalk';
import { bindChalkInput } from './chalk/input';
import { ChalkStage } from './chalk/stage';
import { ChalkVoice } from './chalk/voice';
import { browserHaptics } from './haptics';
import type { Speaker } from './speaker';

const slowest = 1 / 30, sharpest = 2, plainRatio = 1, pixelBudget = 3_200_000;

export interface Classroom { startAgain(): void; picture(): Promise<Blob | null> }
interface Room { canvas: HTMLCanvasElement; cursor: HTMLElement; speaker: Speaker; onOpen(): void; onTrouble(message: string): void }

export function openClassroom({ canvas, cursor, speaker, onOpen, onTrouble }: Room): Classroom {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Chalk needs WebGL 2.');

  const isRoomy = !matchMedia('(pointer: coarse)').matches, calmer = matchMedia('(prefers-reduced-motion: reduce)');
  const board = new ChalkBoard(gl, isRoomy), stage = new ChalkStage(gl, board, isRoomy);
  const chalk = new Chalk(board, stage, new ChalkVoice(speaker, browserHaptics()));
  const input = bindChalkInput(canvas, cursor, chalk, () => {});
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), programs = [...board.programs, ...stage.everyProgram];
  let isReady = false, isStopped = false, last = 0, slowFrames = 0, ceiling = sharpest;

  function prepare() {
    if (!programs.every(program => program.isBuilt(parallel))) return;
    stage.bakeRoom(); board.openSome(Infinity);
    isReady = true;
    resize(); chalk.update(1 / 60); chalk.show(1 / 60);
    onOpen();
  }

  function resize() {
    if (!isReady || isStopped) return;
    const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight);
    const affordable = Math.max(plainRatio, Math.sqrt(pixelBudget / (width * height)));
    const ratio = Math.min(devicePixelRatio || 1, affordable, ceiling);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    chalk.framed(width / height); stage.resize(canvas.width, canvas.height);
    chalk.show(0);
  }

  function easeWhenSlow(elapsed: number) {
    slowFrames = elapsed > 1 / 50 && elapsed < 0.09 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames < 90 || ceiling <= plainRatio) return;
    ceiling = Math.max(plainRatio, Math.min(ceiling, canvas.width / Math.max(1, canvas.clientWidth)) * 0.8); slowFrames = 0;
    resize();
  }

  function stop(message: string) { isStopped = true; input.dispose(); speaker.hush(); onTrouble(message); }

  function tick(now: number) {
    if (isStopped) return;
    const elapsed = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(elapsed, slowest);
    last = now;
    try {
      if (!isReady) prepare();
      else { input.advance(dt); chalk.update(dt); chalk.show(dt); easeWhenSlow(elapsed); }
    } catch (error) { stop(error instanceof Error ? error.message : 'Chalk stopped.'); return; }
    requestAnimationFrame(tick);
  }

  canvas.addEventListener('webglcontextlost', () => stop('The graphics were interrupted.'));
  calmer.addEventListener('change', () => chalk.calm(calmer.matches));
  new ResizeObserver(resize).observe(canvas);
  chalk.calm(calmer.matches);
  requestAnimationFrame(tick);

  return {
    startAgain() {
      if (!isReady || isStopped) return;
      input.clear(); speaker.hush(); chalk.startAgain(); board.openSome(Infinity); chalk.show(0);
    },
    picture() {
      if (!isReady || isStopped) return Promise.resolve(null);
      chalk.show(0);
      return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    },
  };
}
