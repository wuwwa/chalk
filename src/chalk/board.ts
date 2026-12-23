import { boardPasses, type BoardPass } from './board-shaders';
import { dropSheet, makeSheet, Program, wholeSheet, type Sheet } from './gl';
import { chalks, dabLimit, gap, layout, type ChalkMake, type Four, type Pair, type Place } from './layout';
import { printBrush, slate, type Region } from './slates';
import { lessonInk, lessonSweeps } from './lesson';
import { Trace, type Dab } from './trace';

const scratchSide = 1024, longestWipe = 1.2, smearReach = 0.62, finest = 240, tileSide = 256, look = 3;
const names = Object.keys(boardPasses) as BoardPass[];

interface Patch { x: number; y: number; width: number; height: number }
interface Job { corner?: number; colour?: Four; tool?: Four; motion?: Four }
const none: Four = [0, 0, 0, 0];

export class ChalkBoard {
  readonly live: Sheet;
  readonly ground: Sheet;
  readonly touched = new Set<number>();
  trace = new Trace();
  private traceBefore = this.trace;
  private readonly before: Sheet;
  private readonly memory: Sheet;
  private readonly density: number;
  private readonly grainOfTile: number;
  private readonly passes: Record<BoardPass, Program>;
  private readonly ink: WebGLTexture;
  private readonly printing: Program;
  private readonly paper: Sheet;
  private remembered: Patch | null = null;
  private opening: (() => void)[] = [];

  constructor(private readonly gl: WebGL2RenderingContext, isRoomy: boolean) {
    const canBlend = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    const deep = isRoomy && canBlend ? gl.RGBA16F : gl.RGBA8;
    this.density = Math.min(finest, Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE) / layout.boardWidth));
    const width = Math.floor(layout.boardWidth * this.density), height = Math.floor(layout.boardHeight * this.density);
    this.live = makeSheet(gl, deep, width, height);
    this.ground = makeSheet(gl, gl.RGBA8, width, height);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.live.frame);
    this.grainOfTile = deep === gl.RGBA8 ? gl.UNSIGNED_BYTE : gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.HALF_FLOAT ? gl.HALF_FLOAT : gl.FLOAT;
    this.before = makeSheet(gl, deep, scratchSide, scratchSide);
    this.memory = makeSheet(gl, deep, scratchSide, scratchSide);
    this.passes = Object.fromEntries(names.map(name => [name, new Program(gl, wholeSheet, boardPasses[name])])) as Record<BoardPass, Program>;
    this.ink = gl.createTexture();
    this.printing = new Program(gl, wholeSheet, printBrush);
    this.paper = makeSheet(gl, gl.RGBA8, slate.printWidth, slate.printHeight);
    this.layOut();
  }

  get programs() { return [...Object.values(this.passes), this.printing]; }
  get shape() { return [look, this.live.width, this.live.height, this.grainOfTile, tileSide].join(' '); }
  get isOpen() { return !this.opening.length; }

  openSome(milliseconds: number) {
    const until = performance.now() + milliseconds;
    while (this.opening.length && performance.now() < until) this.opening.shift()!();
  }

  layOut() {
    this.trace = new Trace(); this.remembered = null;
    const whole = this.patch([-100, -100], [100, 100])!, tiles = this.tiles(whole), colour: Four = [...chalks[0].colour, 1];
    this.opening = [
      ...tiles.map(tile => () => this.run('prepareGround', {}, tile, { target: this.ground, keepsOld: false })),
      () => this.loadInk(),
      ...tiles.map(tile => () => this.run('layLesson', { colour }, tile, { keepsOld: false })),
      ...lessonSweeps().map(sweep => () => {
        for (let index = 1; index < sweep.path.length; index++) this.wipe(sweep.path[index - 1], sweep.path[index], sweep.facing, sweep.halves, sweep.bite);
      }),
    ];
  }

  remember([x, y]: Pair) {
    this.trace.lifted();
    this.traceBefore = this.trace.copy();
    this.remembered = this.patch([x - 2.1, y - 2.1], [x + 2.1, y + 2.1]);
    if (this.remembered) this.copy(this.live, this.memory, this.remembered, true);
  }

  takeBack() {
    if (!this.remembered) return;
    this.copy(this.memory, this.live, this.remembered, false);
    this.touch(this.remembered);
    this.trace = this.traceBefore; this.remembered = null;
  }

  lifted() { this.trace.lifted(); }

  draw(dabs: readonly Dab[], make: ChalkMake) {
    this.trace.laid(dabs);
    for (let first = 0; first < dabs.length; first += dabLimit) {
      const part = dabs.slice(first, first + dabLimit), low: Pair = [Infinity, Infinity], high: Pair = [-Infinity, -Infinity];
      for (const dab of part) for (const axis of [0, 1]) {
        const reach = dab.width * (1.8 + 1.4 * dab.crush);
        low[axis] = Math.min(low[axis], dab.start[axis] - reach, dab.end[axis] - reach);
        high[axis] = Math.max(high[axis], dab.start[axis] + reach, dab.end[axis] + reach);
      }
      const patch = this.patch(low, high);
      if (!patch) continue;
      const far = part.reduce((sum, dab) => sum + gap(dab.start, dab.end), 0);
      this.run('drawChalk', {
        colour: [...make.colour, 1], motion: [make.silk, 0, 0, 0],
        tool: [part.length, Math.min(0.6, far / layout.chalkRadius * 0.35), 0, 0],
      }, patch, { dabs: part });
    }
  }

  strike([x, y]: Pair, power: number, colour: Place, seed: number) {
    const reach = 0.5 + 0.95 * power, patch = this.patch([x - reach, y - reach], [x + reach, y + reach]);
    if (patch) this.run('strikeChalk', { corner: seed, colour: [...colour, 1], tool: [x, y, reach, power] }, patch);
  }

  wipe(start: Pair, end: Pair, facing: number, halves: Pair, bite: number, load = 0) {
    const far = gap(start, end), pieces = Math.ceil(far / longestWipe);
    if (!pieces) return;
    const at = (piece: number): Pair => [start[0] + (end[0] - start[0]) * piece / pieces, start[1] + (end[1] - start[1]) * piece / pieces];
    for (let piece = 0; piece < pieces; piece++) this.wipePiece(at(piece), at(piece + 1), facing, halves, bite, load);
  }

  private wipePiece(start: Pair, end: Pair, facing: number, halves: Pair, bite: number, load: number) {
    const reach = Math.hypot(...halves) + smearReach;
    const patch = this.patch([Math.min(start[0], end[0]) - reach, Math.min(start[1], end[1]) - reach], [Math.max(start[0], end[0]) + reach, Math.max(start[1], end[1]) + reach]);
    if (!patch) return;
    this.trace.wiped(start, end, facing, halves);
    this.run('wipeChalk', {
      corner: bite, colour: [1, 1, 1, load], tool: [...start, Math.cos(facing), Math.sin(facing)], motion: [end[0] - start[0], end[1] - start[1], ...halves],
    }, patch);
  }

  printFelt([x, y]: Pair, facing: number, amount: number) {
    const patch = this.patch([x - 0.75, y - 0.75], [x + 0.75, y + 0.75]);
    if (patch) this.run('printFelt', { corner: amount, colour: [...chalks[0].colour, 1], tool: [x, y, Math.cos(facing), Math.sin(facing)], motion: [0, 0, ...layout.eraserHalf] }, patch);
  }

  print({ low, high }: Region): Uint8Array<ArrayBuffer> {
    const { gl, paper } = this, bytes = new Uint8Array(paper.width * paper.height * 4);
    this.printing.use().four('region', [...low, ...high]).two('sheetSize', paper.width, paper.height).sheet('live', 0, this.live.texture);
    gl.bindFramebuffer(gl.FRAMEBUFFER, paper.frame); gl.viewport(0, 0, paper.width, paper.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, paper.width, paper.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    return bytes;
  }

  async readTile(tile: number): Promise<Uint8Array<ArrayBuffer>> {
    const { gl, grainOfTile } = this, { x, y, width, height } = this.tileAt(tile), size = grainOfTile === gl.UNSIGNED_BYTE ? 4 : grainOfTile === gl.HALF_FLOAT ? 8 : 16;
    const bytes = new Uint8Array(width * height * size), holder = gl.createBuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.live.frame);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, holder); gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes.length, gl.STREAM_READ);
    gl.readPixels(x, y, width, height, gl.RGBA, grainOfTile, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise(done => setTimeout(done, 8));
    gl.deleteSync(fence);
    if (gl.isContextLost()) throw new Error('The graphics were interrupted.');
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, holder); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, bytes); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(holder);
    return bytes;
  }

  writeTile(tile: number, bytes: Uint8Array) {
    const { gl, grainOfTile } = this, { x, y, width, height } = this.tileAt(tile), { buffer } = bytes;
    const grains = grainOfTile === gl.UNSIGNED_BYTE ? bytes : grainOfTile === gl.HALF_FLOAT ? new Uint16Array(buffer) : new Float32Array(buffer);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.live.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RGBA, grainOfTile, grains);
  }

  private get tilesAcross() { return Math.ceil(this.live.width / tileSide); }
  private tileAt(tile: number): Patch {
    const x = tile % this.tilesAcross * tileSide, y = Math.floor(tile / this.tilesAcross) * tileSide;
    return { x, y, width: Math.min(tileSide, this.live.width - x), height: Math.min(tileSide, this.live.height - y) };
  }
  private touch({ x, y, width, height }: Patch) {
    const place = (pixel: number) => Math.floor(pixel / tileSide);
    for (let row = place(y); row <= place(y + height - 1); row++) for (let column = place(x); column <= place(x + width - 1); column++) this.touched.add(row * this.tilesAcross + column);
  }

  dispose() {
    const { gl } = this;
    this.programs.forEach(program => program.dispose());
    [this.live, this.ground, this.before, this.memory, this.paper].forEach(sheet => dropSheet(gl, sheet));
    gl.deleteTexture(this.ink);
  }

  private loadInk() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ink);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, lessonInk());
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  }

  private patch(low: Pair, high: Pair): Patch | null {
    const { density, live } = this, { boardLeft, boardTop } = layout;
    const x = Math.max(0, Math.floor((low[0] - boardLeft) * density)), y = Math.max(0, Math.floor((boardTop - high[1]) * density));
    const width = Math.min(live.width, Math.floor((high[0] - boardLeft) * density) + 1) - x, height = Math.min(live.height, Math.floor((boardTop - low[1]) * density) + 1) - y;
    return width > 0 && height > 0 ? { x, y, width, height } : null;
  }

  private tiles(patch: Patch): Patch[] {
    const starts = (size: number) => Array.from({ length: Math.ceil(size / scratchSide) }, (_, index) => index * scratchSide);
    return starts(patch.height).flatMap(y => starts(patch.width).map(x => ({
      x: patch.x + x, y: patch.y + y, width: Math.min(scratchSide, patch.width - x), height: Math.min(scratchSide, patch.height - y),
    })));
  }

  private copy(from: Sheet, to: Sheet, { x, y, width, height }: Patch, isFromBoard: boolean) {
    const { gl } = this, [sx, sy, tx, ty] = isFromBoard ? [x, y, 0, 0] : [0, 0, x, y];
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.frame);
    gl.blitFramebuffer(sx, sy, sx + width, sy + height, tx, ty, tx + width, ty + height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  private run(name: BoardPass, job: Job, patch: Patch, { target = this.live, keepsOld = true, dabs = [] as readonly Dab[] } = {}) {
    if (Math.max(patch.width, patch.height) > scratchSide) {
      for (const tile of this.tiles(patch)) this.run(name, job, tile, { target, keepsOld, dabs });
      return;
    }
    const { gl } = this;
    if (keepsOld) this.copy(this.live, this.before, patch, true);
    if (target === this.live) this.touch(patch);
    const program = this.passes[name].use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.viewport(0, 0, target.width, target.height);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(patch.x, patch.y, patch.width, patch.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    program.four('jobCorner', [patch.x, patch.y, 0, job.corner ?? 0]).four('jobBoard', [layout.boardLeft, layout.boardTop, this.density, 0])
      .four('jobColour', job.colour ?? none).four('jobTool', job.tool ?? none).four('jobMotion', job.motion ?? none).four('jobSpan', [patch.width, patch.height, 0, 0]);
    if (target !== this.ground) program.sheet('ground', 0, this.ground.texture);
    if (keepsOld) program.sheet('before', 1, this.before.texture);
    if (name === 'layLesson') program.sheet('ink', 2, this.ink);
    if (dabs.length) {
      program.four('dabLines', dabs.flatMap(dab => [...dab.start, ...dab.end]));
      program.four('dabTouches', dabs.flatMap(dab => [dab.press, dab.run, dab.width, dab.crush]));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
  }
}
