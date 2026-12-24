import { boardPasses, type BoardPass } from './board-shaders';
import { dropSheet, makeSheet, Program, wholeSheet, type Sheet } from './gl';
import { dabLimit, gap, layout, type Four, type Pair, type Place } from './layout';
import { makeOf, plainWhite, smoothWhite, type ChalkMake } from './makes';
import { History, poolSlots } from './history';
import { lessonInk, lessonSweeps, wipedSweeps } from './lesson';
import { dabsOf, type Page } from './pages';
import { Trace, type Dab } from './trace';

const boardChalk: Four = [...makeOf(plainWhite)!.colour, 1], layer = { soft: 0.75, thin: 0.3 };
const scratchSide = 1024, longestWipe = 1.2, smearReach = 0.62, finest = { roomy: 200, small: 180 }, tileSide = 256, look = 5;
const poolAcross = 8, poolSpot = (slot: number): Pair => [slot % poolAcross * tileSide, Math.floor(slot / poolAcross) * tileSide];
const names = Object.keys(boardPasses) as BoardPass[];

interface Patch { x: number; y: number; width: number; height: number }
interface Job { corner?: number; colour?: Four; tool?: Four; motion?: Four }
const outlineMargin = 0.4;
const none: Four = [0, 0, 0, 0];

function layeredBy({ kind, mark }: ChalkMake, far: number) {
  if (kind !== 'soft' && kind !== 'thin') return Math.min(0.6, far / layout.chalkRadius * 0.35);
  return 1 - Math.exp(-layer[kind] * Math.min(1, far / (mark * 2)));
}

export class ChalkBoard {
  readonly live: Sheet;
  readonly ground: Sheet;
  readonly touched = new Set<number>();
  roll = 0;
  isWiped = false;
  trace = new Trace();
  private readonly before: Sheet;
  private readonly pool: Sheet;
  private readonly history: History;
  private readonly density: number;
  private readonly grainOfTile: number;
  private readonly passes: Record<BoardPass, Program>;
  private readonly ink: WebGLTexture;
  private opening: (() => void)[] = [];
  private hasGround = false;
  outline: { sheet: Sheet; box: Four } | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, isRoomy: boolean, private readonly page: Page | null) {
    const canBlend = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    const deep = isRoomy && canBlend ? gl.RGBA16F : gl.RGBA8;
    this.density = Math.min(isRoomy ? finest.roomy : finest.small, Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(layout.boardWidth, layout.loop)));
    const width = Math.floor(layout.boardWidth * this.density), height = layout.loop * this.density;
    this.live = makeSheet(gl, deep, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.ground = makeSheet(gl, gl.RGBA8, width, height / 2);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.live.frame);
    this.grainOfTile = deep === gl.RGBA8 ? gl.UNSIGNED_BYTE : gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.HALF_FLOAT ? gl.HALF_FLOAT : gl.FLOAT;
    this.before = makeSheet(gl, deep, scratchSide, scratchSide);
    this.pool = makeSheet(gl, deep, poolAcross * tileSide, poolSlots / poolAcross * tileSide);
    this.history = new History({
      store: (tile, slot) => { const patch = this.tileAt(tile); this.copy(this.live, this.pool, patch, [patch.x, patch.y], poolSpot(slot)); },
      restore: (tile, slot) => { const patch = this.tileAt(tile); this.copy(this.pool, this.live, patch, poolSpot(slot), [patch.x, patch.y]); this.touched.add(tile); },
    });
    this.passes = Object.fromEntries(names.map(name => [name, new Program(gl, wholeSheet, boardPasses[name])])) as Record<BoardPass, Program>;
    this.ink = gl.createTexture();
    this.isWiped = !!page;
    this.layOut();
  }

  get programs() { return Object.values(this.passes); }
  get shape() { return [look, this.live.width, this.live.height, this.grainOfTile, tileSide].join(' '); }
  get isOpen() { return !this.opening.length; }

  openSome(milliseconds: number) {
    const until = performance.now() + milliseconds;
    while (this.opening.length && performance.now() < until) this.opening.shift()!();
  }

  layOut() {
    this.trace = new Trace(); this.history.clear();
    const { width, height } = this.live, tiles = this.tiles({ x: 0, y: 0, width, height }), soil = this.tiles({ x: 0, y: 0, width, height: this.ground.height });
    this.opening = [
      ...this.hasGround ? [] : soil.map(tile => () => this.run('prepareGround', {}, tile, { target: this.ground, keepsOld: false })),
      ...this.page && !this.outline ? [() => this.drawOutline(this.page!)] : [],
      () => this.loadInk(),
      ...tiles.map(tile => () => this.run('layLesson', { colour: boardChalk }, tile, { keepsOld: false })),
      () => { this.hasGround = true; this.dropInk(); },
      ...[...lessonSweeps(), ...this.isWiped ? wipedSweeps() : []].map(sweep => () => {
        for (let index = 1; index < sweep.path.length; index++) this.wipeLoop(sweep.path[index - 1], sweep.path[index], sweep.facing, sweep.halves, sweep.bite);
      }),
    ];
  }

  private drawOutline(page: Page) {
    const { gl, live, density } = this, { boardLeft, boardTop } = layout, places = page.lines.flat();
    this.draw(dabsOf(page), smoothWhite);
    this.trace = new Trace(); this.history.clear();
    const across = places.map(([x]) => x), up = places.map(([, y]) => y);
    const x = Math.floor((Math.min(...across) - outlineMargin - boardLeft) * density), y = Math.floor((boardTop - Math.max(...up) - outlineMargin) * density);
    const width = Math.ceil((Math.max(...across) + outlineMargin - boardLeft) * density) - x, height = Math.ceil((boardTop - Math.min(...up) + outlineMargin) * density) - y;
    const sheet = makeSheet(gl, gl.RGBA8, width, height);
    this.copy(live, sheet, { x, y, width, height }, [x, y], [0, 0]);
    this.outline = { sheet, box: [boardLeft + x / density, y / density, width / density, height / density] };
  }

  warm() {
    for (const name of ['drawChalk', 'strikeChalk', 'printFelt'] as const) this.run(name, {}, { x: 0, y: 0, width: 1, height: 1 }, { target: this.pool, keepsOld: false });
  }

  beginStep() {
    this.trace.lifted();
    this.history.begin(this.trace.copy());
  }
  forgetSteps() { this.history.clear(); }
  endStep(strokes: number) { this.history.end(strokes); }
  takeBack() { return this.goBack(this.history.revertOpen()); }
  stepBack(strokes: number) { return this.goBack(this.history.revertTo(strokes)); }
  private goBack(trace: Trace | null) {
    if (trace) this.trace = trace;
    return !!trace;
  }

  lifted() { this.trace.lifted(); }

  coatAt(place: Pair) { return this.trace.ground(this.onLoop(place)); }
  private onLoop([x, y]: Pair): Pair { return [x, y + this.roll]; }

  draw(marks: readonly Dab[], make: ChalkMake) {
    const dabs = marks.map(dab => ({ ...dab, start: this.onLoop(dab.start), end: this.onLoop(dab.end) }));
    this.trace.laid(dabs);
    for (let first = 0; first < dabs.length; first += dabLimit) {
      const part = dabs.slice(first, first + dabLimit), low: Pair = [Infinity, Infinity], high: Pair = [-Infinity, -Infinity];
      for (const dab of part) for (const axis of [0, 1]) {
        const reach = dab.width * (1.8 + 1.4 * dab.crush);
        low[axis] = Math.min(low[axis], dab.start[axis] - reach, dab.end[axis] - reach);
        high[axis] = Math.max(high[axis], dab.start[axis] + reach, dab.end[axis] + reach);
      }
      const far = part.reduce((sum, dab) => sum + gap(dab.start, dab.end), 0);
      this.paint('drawChalk', low, high, {
        colour: [...make.colour, 1], motion: [make.silk, make.kind === 'soft' ? 1 : 0, 0, 0],
        tool: [part.length, layeredBy(make, far), 0, 0],
      }, part);
    }
  }

  strike(place: Pair, power: number, colour: Place, seed: number) {
    const reach = 0.5 + 0.95 * power, [x, y] = this.onLoop(place);
    this.paint('strikeChalk', [x - reach, y - reach], [x + reach, y + reach], { corner: seed, colour: [...colour, 1], tool: [x, y, reach, power] });
  }

  wipe(start: Pair, end: Pair, facing: number, halves: Pair, bite: number, load: number) {
    this.wipeLoop(this.onLoop(start), this.onLoop(end), facing, halves, bite, load);
  }

  private wipeLoop(start: Pair, end: Pair, facing: number, halves: Pair, bite: number, load = 0) {
    const far = gap(start, end), pieces = Math.ceil(far / longestWipe);
    if (!pieces) return;
    const at = (piece: number): Pair => [start[0] + (end[0] - start[0]) * piece / pieces, start[1] + (end[1] - start[1]) * piece / pieces];
    for (let piece = 0; piece < pieces; piece++) this.wipePiece(at(piece), at(piece + 1), facing, halves, bite, load);
  }

  private wipePiece(start: Pair, end: Pair, facing: number, halves: Pair, bite: number, load: number) {
    const reach = Math.hypot(...halves) + smearReach;
    const low: Pair = [Math.min(start[0], end[0]) - reach, Math.min(start[1], end[1]) - reach], high: Pair = [Math.max(start[0], end[0]) + reach, Math.max(start[1], end[1]) + reach];
    this.trace.wiped(start, end, facing, halves);
    this.paint('wipeChalk', low, high, {
      corner: bite, colour: [1, 1, 1, load], tool: [...start, Math.cos(facing), Math.sin(facing)], motion: [end[0] - start[0], end[1] - start[1], ...halves],
    });
  }

  printFelt(place: Pair, facing: number, halves: Pair, amount: number) {
    const [x, y] = this.onLoop(place);
    this.paint('printFelt', [x - 0.75, y - 0.75], [x + 0.75, y + 0.75], { corner: amount, colour: boardChalk, tool: [x, y, Math.cos(facing), Math.sin(facing)], motion: [0, 0, ...halves] });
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
    for (let row = place(y); row <= place(y + height - 1); row++) for (let column = place(x); column <= place(x + width - 1); column++) {
      const tile = row * this.tilesAcross + column;
      this.history.before(tile); this.touched.add(tile);
    }
  }

  dispose() {
    const { gl } = this;
    this.programs.forEach(program => program.dispose());
    [this.live, this.ground, this.before, this.pool].forEach(sheet => dropSheet(gl, sheet));
    if (this.outline) dropSheet(gl, this.outline.sheet);
    gl.deleteTexture(this.ink);
  }

  private dropInk() {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.ink);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }

  private loadInk() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ink);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, lessonInk());
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  }

  private patches(low: Pair, high: Pair): { patch: Patch; top: number }[] {
    const { density, live } = this, { boardLeft, boardTop, loop } = layout;
    const x = Math.max(0, Math.floor((low[0] - boardLeft) * density)), width = Math.min(live.width, Math.floor((high[0] - boardLeft) * density) + 1) - x;
    const first = Math.floor((boardTop - high[1]) / loop), last = Math.floor((boardTop - low[1]) / loop);
    return Array.from({ length: last - first + 1 }, (_, turn) => {
      const top = boardTop - (first + turn) * loop, y = Math.max(0, Math.floor((top - high[1]) * density));
      return { patch: { x, y, width, height: Math.min(live.height, Math.floor((top - low[1]) * density) + 1) - y }, top };
    }).filter(({ patch }) => patch.width > 0 && patch.height > 0);
  }

  private paint(name: BoardPass, low: Pair, high: Pair, job: Job, dabs: readonly Dab[] = []) {
    for (const { patch, top } of this.patches(low, high)) this.run(name, job, patch, { top, dabs });
  }

  private tiles(patch: Patch): Patch[] {
    const starts = (size: number) => Array.from({ length: Math.ceil(size / scratchSide) }, (_, index) => index * scratchSide);
    return starts(patch.height).flatMap(y => starts(patch.width).map(x => ({
      x: patch.x + x, y: patch.y + y, width: Math.min(scratchSide, patch.width - x), height: Math.min(scratchSide, patch.height - y),
    })));
  }

  private copy(from: Sheet, to: Sheet, { width, height }: Patch, [sx, sy]: Pair, [tx, ty]: Pair) {
    const { gl } = this;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.frame);
    gl.blitFramebuffer(sx, sy, sx + width, sy + height, tx, ty, tx + width, ty + height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  private run(name: BoardPass, job: Job, patch: Patch, { target = this.live, keepsOld = true, top = layout.boardTop, dabs = [] as readonly Dab[] } = {}) {
    if (Math.max(patch.width, patch.height) > scratchSide) {
      for (const tile of this.tiles(patch)) this.run(name, job, tile, { target, keepsOld, top, dabs });
      return;
    }
    const { gl } = this;
    if (keepsOld) this.copy(this.live, this.before, patch, [patch.x, patch.y], [0, 0]);
    if (target === this.live) this.touch(patch);
    const program = this.passes[name].use();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.viewport(0, 0, target.width, target.height);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(patch.x, patch.y, patch.width, patch.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    program.four('jobCorner', [patch.x, patch.y, 0, job.corner ?? 0]).four('jobBoard', [layout.boardLeft, top, this.density, 0])
      .four('jobColour', job.colour ?? none).four('jobTool', job.tool ?? none).four('jobMotion', job.motion ?? none).four('jobSpan', [patch.width, patch.height, this.live.width, this.live.height]);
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
