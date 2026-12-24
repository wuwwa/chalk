import type { ChalkBoard } from './board';
import { grainLimit, moteCount, puffLimit, type Airborne } from './dust';
import type { SeenEraser } from './eraser';
import { brush, dropSheet, makeSheet, Program, wholeSheet, type Sheet } from './gl';
import { Lamp } from './lamps';
import { layout, wrapped, type Pair, type Place } from './layout';
import type { ChalkMake } from './makes';
import { furniture, lamp, lampShape } from './room-props';
import { roomBakes, roomBrushes } from './room-shaders';
import { mostHeld, sceneBrushes } from './scene-shaders';
import { chalkStick, panel, roundedBox, type Shape } from './shape';
import { shadowBrush, slate, slateBrush, SlateWall } from './slates';
import type { ChalkPiece, Pose as StickPose } from './stick';
import { add, between, cross, dot, minus, still, times, unit, type Turn } from './vectors';
import { mostErasers, mostSticks } from './tray';
import type { ChalkView } from './view';

const solidVertex = `#version 300 es
uniform mat4 lens, sight;
uniform vec4 turn, wash;
uniform vec3 origin, grow;
in vec3 place, normal;
in vec2 skin;
out vec3 worldPlace, worldNormal, viewPlace;
out vec2 skinPlace;
out vec4 tint;
vec3 turned(vec3 v) { return v + 2.0 * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
void main() {
  worldPlace = origin + turned(place * grow);
  worldNormal = turned(normal / grow);
  vec4 seen = sight * vec4(worldPlace, 1.0);
  viewPlace = seen.xyz; skinPlace = skin; tint = wash;
  gl_Position = lens * seen;
}
`;
const airVertex = `#version 300 es
uniform mat4 lens, sight;
in vec3 place;
in vec2 skin;
in vec4 colour;
out vec3 worldPlace, worldNormal, viewPlace;
out vec2 skinPlace;
out vec4 tint;
void main() {
  vec4 seen = sight * vec4(place, 1.0);
  worldPlace = place; worldNormal = vec3(0.0, 0.0, 1.0); viewPlace = seen.xyz; skinPlace = skin; tint = colour;
  gl_Position = lens * seen;
}
`;
const develop = brush('uniform sampler2D photo;', `vec3 lit = texelFetch(photo, ivec2(gl_FragCoord.xy), 0).rgb;
painted = vec4(mix(lit * 12.92, 1.055 * pow(max(lit, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lit)), 1.0);`);

const mistOver = brush('uniform sampler2D mist; uniform vec2 whole;', 'painted = texture(mist, gl_FragCoord.xy / whole);');

const solids = { ...roomBrushes, board: sceneBrushes.board, ledge: sceneBrushes.ledge, stick: sceneBrushes.stick, eraser: sceneBrushes.eraser };
type Solid = keyof typeof solids;
interface Mesh { form: WebGLVertexArrayObject; count: number; buffers: WebGLBuffer[] }
interface Pose { origin?: Place; turn?: Turn; grow?: Place }
const nowhere = [0, 0, 0, 0], white = [1, 1, 1, 1], blur = 0.022, floats = 9, quadCorners: Pair[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

class Quads {
  readonly data: Float32Array;
  readonly mesh: Mesh;
  count = 0;
  constructor(private readonly gl: WebGL2RenderingContext, private readonly limit: number) {
    this.data = new Float32Array(limit * 4 * floats);
    const form = gl.createVertexArray(), corners = gl.createBuffer(), order = gl.createBuffer();
    gl.bindVertexArray(form);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (const [slot, size, offset] of [[0, 3, 0], [2, 2, 3], [3, 4, 5]]) { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, floats * 4, offset * 4); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(Array.from({ length: limit }, (_, quad) => [0, 1, 2, 0, 2, 3].map(corner => quad * 4 + corner)).flat()), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.mesh = { form, count: 0, buffers: [corners, order] };
  }
  add(place: Place, across: Pair, up: Pair, tint: Place, alpha: number, seed = 0) {
    if (this.count >= this.limit) return;
    let slot = this.count++ * 4 * floats;
    const { data } = this;
    for (const [x, y] of quadCorners) {
      data[slot++] = place[0] + across[0] * x + up[0] * y; data[slot++] = place[1] + across[1] * x + up[1] * y; data[slot++] = place[2];
      data[slot++] = x + seed * 4; data[slot++] = y;
      data[slot++] = tint[0]; data[slot++] = tint[1]; data[slot++] = tint[2]; data[slot++] = alpha;
    }
  }
  send() {
    const { gl } = this;
    this.mesh.count = this.count * 6;
    if (!this.count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh.buffers[0]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 4 * floats);
    this.count = 0;
  }
}

export interface SeenStick { make: ChalkMake; pose: StickPose; length: number }
export interface Scene { held: SeenStick[]; lying: SeenStick[]; eraser: SeenEraser | null; spareErasers: SeenEraser[]; piece: ChalkPiece | null; dust: Airborne; view: ChalkView; time: number; dt: number }

export class ChalkStage {
  readonly lamps = lamp.pivots.map(pivot => new Lamp(pivot));
  readonly slates = new SlateWall();
  isCalm = false;
  private readonly programs: Record<Solid, Program>;
  private readonly air: { grain: Program; puff: Program };
  private readonly baking: { planks: Program; shadows: Program };
  private readonly developing: Program;
  private readonly misting: Program;
  private readonly hanging: { slate: Program; shadow: Program };
  private readonly slateMeshes: { slate: Mesh; shadow: Mesh };
  private readonly prints: WebGLTexture;
  private readonly meshes: Record<'panel' | 'ledge' | 'furniture' | 'lamp' | 'floor' | 'felt' | 'block', Mesh>;
  private readonly walls: Mesh[];
  private readonly stickMeshes = new Map<ChalkMake, Mesh>();
  private readonly lyingEnds = new Float32Array(mostSticks * 8);
  private readonly lyingFelts = new Float32Array(mostErasers * 4);
  private readonly grains: Quads;
  private readonly puffs: Quads;
  private readonly planks: Sheet;
  private readonly shadows: Sheet;
  private readonly blank: WebGLVertexArrayObject;
  private film: { frame: WebGLFramebuffer; colour: WebGLRenderbuffer; depth: WebGLRenderbuffer; photo: Sheet; mist: Sheet; mistDepth: WebGLRenderbuffer } | null = null;
  private width = 1;
  private height = 1;
  private kick: Pair = [0, 0];
  private kickSpeed: Pair = [0, 0];

  constructor(private readonly gl: WebGL2RenderingContext, private readonly board: ChalkBoard, makes: readonly ChalkMake[], isRoomy: boolean) {
    const solid = (name: Solid) => new Program(gl, solidVertex, solids[name]);
    this.programs = Object.fromEntries((Object.keys(solids) as Solid[]).map(name => [name, solid(name)])) as Record<Solid, Program>;
    this.air = { grain: new Program(gl, airVertex, sceneBrushes.grain), puff: new Program(gl, airVertex, sceneBrushes.puff) };
    this.baking = { planks: new Program(gl, wholeSheet, roomBakes.planks), shadows: new Program(gl, wholeSheet, roomBakes.shadows) };
    this.developing = new Program(gl, wholeSheet, develop);
    this.misting = new Program(gl, wholeSheet, mistOver);
    this.hanging = { slate: new Program(gl, solidVertex, slateBrush), shadow: new Program(gl, solidVertex, shadowBrush) };
    const wide = slate.width / 2 + 0.45, tall = slate.height / 2 + 0.45;
    this.slateMeshes = {
      slate: this.mesh(roundedBox([slate.width / 2, slate.height / 2, slate.thick], 0.03, 4)),
      shadow: this.mesh({ ...panel([[-wide, -tall, 0], [wide, -tall, 0], [wide, tall, 0], [-wide, tall, 0]]), skins: [-1, -1, 1, -1, 1, 1, -1, 1] }),
    };
    this.prints = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.prints);
    gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, slate.printWidth * slate.columns, slate.printHeight * slate.rows);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const { ledgeTop, ledgeDepth, ledgeHeight, frame, boardWidth, boardTop, floorHeight: low, ceilingHeight: high, wallDepth: back, eraserHalf } = layout;
    const half = boardWidth / 2 + frame, side = 16, top = boardTop + frame, foot = ledgeTop - 0.1;
    this.meshes = {
      panel: this.mesh(panel([[-half, foot, 0], [half, foot, 0], [half, top, 0], [-half, top, 0]])),
      ledge: this.mesh(roundedBox([half, ledgeHeight / 2, ledgeDepth / 2], 0.035, 4)),
      furniture: this.mesh(furniture()), lamp: this.mesh(lampShape()),
      floor: this.mesh(panel([[-20, low, 60], [20, low, 60], [20, low, back], [-20, low, back]])),
      felt: this.mesh(roundedBox([eraserHalf[0] - 0.01, eraserHalf[1] - 0.01, 0.11], 0.03, 5)),
      block: this.mesh(roundedBox([...eraserHalf, 0.08], 0.055, 5)),
    };
    this.walls = [
      panel([[-side, low, back], [side, low, back], [side, high, back], [-side, high, back]]),
      panel([[-side, high, back], [side, high, back], [side, high, 60], [-side, high, 60]]),
      panel([[-side, low, 60], [-side, low, back], [-side, high, back], [-side, high, 60]]),
      panel([[side, low, back], [side, low, 60], [side, high, 60], [side, high, back]]),
    ].map(shape => this.mesh(shape));
    makes.forEach((make, index) => this.stickMeshes.set(make, this.mesh(chalkStick(make, index + 3))));
    this.grains = new Quads(gl, grainLimit + moteCount);
    this.puffs = new Quads(gl, puffLimit);
    const fine = isRoomy ? 1 : 2;
    this.planks = makeSheet(gl, gl.RGBA8, 2048 / fine, 2560 / fine, 11);
    this.shadows = makeSheet(gl, gl.RG8, 1024 / fine, 1440 / fine);
    this.blank = gl.createVertexArray();
  }

  get everyProgram() { return [...Object.values(this.programs), ...Object.values(this.air), ...Object.values(this.baking), this.developing, this.misting, ...Object.values(this.hanging)]; }

  bakeRoom() {
    const { gl } = this;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    for (const [program, sheet] of [[this.baking.planks, this.planks], [this.baking.shadows, this.shadows]] as const) {
      program.use().two('sheetSize', sheet.width, sheet.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame); gl.viewport(0, 0, sheet.width, sheet.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.planks.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }

  resize(width: number, height: number) {
    if (this.film && width === this.width && height === this.height) return;
    const { gl } = this, samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.SRGB8_ALPHA8, gl.SAMPLES)[0] ?? 0);
    this.dropFilm();
    this.width = width; this.height = height;
    const frame = gl.createFramebuffer(), colour = gl.createRenderbuffer(), depth = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    for (const [buffer, format, slot] of [[colour, gl.SRGB8_ALPHA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, buffer);
    }
    const mist = makeSheet(gl, gl.SRGB8_ALPHA8, Math.ceil(width / 2), Math.ceil(height / 2)), mistDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, mistDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, mist.width, mist.height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mistDepth);
    this.film = { frame, colour, depth, photo: makeSheet(gl, gl.SRGB8_ALPHA8, width, height), mist, mistDepth };
  }

  warm() {
    const { gl, film, air, hanging, misting } = this;
    if (!film) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.depthMask(false);
    for (const [frame, program, form] of [
      [film.mist.frame, air.puff, this.puffs.mesh.form], [film.frame, air.grain, this.grains.mesh.form], [film.frame, misting, this.blank],
      [film.frame, hanging.shadow, this.slateMeshes.shadow.form], [film.frame, hanging.slate, this.slateMeshes.slate.form],
    ] as const) {
      program.use();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, 1, 1); gl.bindVertexArray(form);
      if (program === misting) gl.drawArrays(gl.TRIANGLES, 0, 3); else gl.drawElements(gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 0);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  showPrint(slot: number, print: Uint8Array) {
    const { gl } = this, { printWidth, printHeight, columns } = slate;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.prints);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, slot % columns * printWidth, Math.floor(slot / columns) * printHeight, printWidth, printHeight, gl.RGBA, gl.UNSIGNED_BYTE, print);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  nudgeLamp(eye: Place, way: Place) { return this.lamps.some(each => each.nudge(eye, way)); }

  knock(power: number) {
    if (this.isCalm) return;
    this.kickSpeed[0] -= 0.35 * power; this.kickSpeed[1] += 0.55 * power;
  }

  show(scene: Scene) {
    const { gl, film } = this;
    if (!film) return;
    this.settleKick(Math.min(scene.dt, 1 / 60));
    this.slates.update(scene.dt);
    this.lamps.forEach(each => each.update(Math.min(scene.dt, 1 / 30)));
    this.gather(scene.dust, scene.time); this.setDown(scene);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    if (this.puffs.mesh.count) this.drawMist(scene, film);
    gl.bindFramebuffer(gl.FRAMEBUFFER, film.frame); gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0.006, 0.006, 0.005, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawTools(scene);
    this.drawBoard(scene);
    this.drawRoom(scene);
    this.drawSlates(scene);
    if (this.puffs.mesh.count) this.layMist(film);
    if (this.grains.mesh.count) this.drawQuads(this.air.grain, this.grains, scene);
    gl.bindVertexArray(this.blank);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, film.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, film.photo.frame);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST);
    this.developing.use().sheet('photo', 0, film.photo.texture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    const { gl } = this;
    this.dropFilm();
    this.everyProgram.forEach(program => program.dispose());
    [this.planks, this.shadows].forEach(sheet => dropSheet(gl, sheet));
    for (const { form, buffers } of [...Object.values(this.meshes), ...this.walls, ...this.stickMeshes.values(), ...Object.values(this.slateMeshes), this.grains.mesh, this.puffs.mesh]) {
      gl.deleteVertexArray(form); buffers.forEach(buffer => gl.deleteBuffer(buffer));
    }
    gl.deleteTexture(this.prints);
    gl.deleteVertexArray(this.blank);
  }

  private dropFilm() {
    const { gl, film } = this;
    if (!film) return;
    gl.deleteFramebuffer(film.frame); gl.deleteRenderbuffer(film.colour); gl.deleteRenderbuffer(film.depth); dropSheet(gl, film.photo); dropSheet(gl, film.mist); gl.deleteRenderbuffer(film.mistDepth);
    this.film = null;
  }

  private mesh(shape: Shape): Mesh {
    const { gl } = this, form = gl.createVertexArray(), buffers: WebGLBuffer[] = [];
    gl.bindVertexArray(form);
    for (const [slot, size, numbers] of [[0, 3, shape.places], [1, 3, shape.normals], [2, 2, shape.skins]] as const) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, 0, 0);
    }
    const order = gl.createBuffer();
    buffers.push(order);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(shape.corners), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { form, count: shape.corners.length, buffers };
  }

  private settleKick(dt: number) {
    for (const axis of [0, 1]) {
      this.kickSpeed[axis] += (-this.kick[axis] * 2600 - this.kickSpeed[axis] * 62) * dt;
      this.kick[axis] += this.kickSpeed[axis] * dt;
    }
  }

  private endsOf({ pose: { tip, axis }, make, length }: SeenStick) { return [...tip, make.radius, ...add(tip, times(axis, length)), 1]; }
  private setDown({ lying, spareErasers }: Scene) {
    lying.forEach((stick, index) => this.lyingEnds.set(this.endsOf(stick), index * 8));
    spareErasers.forEach(({ shadow }, index) => this.lyingFelts.set(shadow.place, index * 4));
  }

  private light(program: Program, { view, dust, time, eraser, held, lying, spareErasers }: Scene) {
    const shake: Place = [this.kick[0] * view.scale, this.kick[1] * view.scale, 0], eye = view.eye.map((part, axis) => part + shake[axis]) as Place;
    return program.use().sixteen('lens', this.lens(view.slope)).sixteen('sight', this.sight(eye, view.target.map((part, axis) => part + shake[axis]) as Place))
      .three('eyePlace', eye).one('evenly', this.board.outline ? 1 : 0).four('day', [time, view.height, dust.settled, view.openness]).four('feltPlace', eraser?.shadow.place ?? nowhere).four('feltHalves', eraser?.shadow.halves ?? nowhere)
      .four('stickEnds', Array.from({ length: mostHeld }, (_, index) => held[index] ? this.endsOf(held[index]) : [...nowhere, ...nowhere]).flat())
      .four('lyingEnds', this.lyingEnds).four('lyingFelts', this.lyingFelts).four('lyingHalves', spareErasers[0]?.shadow.halves ?? nowhere).two('lyingCount', lying.length, spareErasers.length);
  }

  private lens(slope: number) {
    const near = 0.8, far = 130, tall = 1 / slope;
    return new Float32Array([tall * this.height / this.width, 0, 0, 0, 0, tall, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
  }

  private sight(eye: Place, target: Place) {
    const back = unit(minus(eye, target)), right = unit(cross([0, 1, 0], back)), up = cross(back, right);
    return new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1]);
  }

  private draw(program: Program, mesh: Mesh, { origin = [0, 0, 0], turn = still, grow = [1, 1, 1] }: Pose = {}, tint: readonly number[] = white) {
    program.three('origin', origin).four('turn', turn).three('grow', grow).four('wash', tint);
    this.gl.bindVertexArray(mesh.form);
    this.gl.drawElements(this.gl.TRIANGLES, mesh.count, this.gl.UNSIGNED_SHORT, 0);
  }

  private drawTools(scene: Scene) {
    const { ledge, eraser, stick } = this.programs, { meshes } = this, { ledgeTop, ledgeHeight, ledgeDepth } = layout;
    const sticks = this.light(stick, scene);
    const drawStick = (make: ChalkMake, origin: Place, turn: Turn, length: number) => this.draw(sticks.one('silk', make.silk), this.stickMeshes.get(make)!, { origin, turn, grow: [1, 1, length / make.length] }, [...make.colour, 1]);
    for (const { pose, length, make } of [...scene.held, ...scene.lying]) drawStick(make, pose.tip, between([0, 0, 1], pose.axis), length);
    if (scene.piece) {
      const { make, place, turn, length } = scene.piece;
      drawStick(make, place, turn, length);
    }
    const wipes = this.light(eraser, scene);
    for (const { centre, orientation: turn, load } of [...scene.eraser ? [scene.eraser] : [], ...scene.spareErasers]) {
      this.drawEraser(wipes.one('load', load), meshes.felt, centre, turn, 0.11, 1);
      this.drawEraser(wipes, meshes.block, centre, turn, 0.30, 0);
    }
    this.draw(this.light(ledge, scene), meshes.ledge, { origin: [0, ledgeTop - ledgeHeight / 2, ledgeDepth / 2] });
  }

  private drawBoard(scene: Scene) {
    const { live, ground, outline } = this.board;
    const board = this.light(this.programs.board, scene).sheet('live', 0, live.texture).sheet('ground', 1, ground.texture).one('roll', wrapped(scene.view.roll, layout.loop));
    if (outline) board.sheet('outline', 2, outline.sheet.texture).four('outlineBox', outline.box);
    this.draw(board, this.meshes.panel);
  }

  private drawEraser(program: Program, mesh: Mesh, centre: Place, turn: Turn, out: number, felt: number) {
    const [x, y, z, w] = turn;
    const facing: Place = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
    this.draw(program.one('felt', felt), mesh, { origin: centre.map((part, axis) => part + facing[axis] * out) as Place, turn });
  }

  private drawRoom(scene: Scene) {
    const { wall, floor, props } = this.programs, walls = this.light(wall, scene);
    this.walls.forEach(mesh => this.draw(walls, mesh));
    this.draw(this.light(floor, scene).sheet('planks', 0, this.planks.texture).sheet('shadows', 1, this.shadows.texture), this.meshes.floor);
    const things = this.light(props, scene);
    this.draw(things, this.meshes.furniture);
    this.lamps.forEach(each => this.draw(things, this.meshes.lamp, { origin: each.pivot, turn: each.turn }));
  }

  private drawSlates(scene: Scene) {
    const { gl } = this, { poses } = this.slates;
    if (!poses.length) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const shadows = this.light(this.hanging.shadow, scene);
    for (const { place: [x, y, z], grow, cover } of poses) for (const [isOnBoard, depth] of [[0, layout.wallDepth], [1, 0]] as const) {
      const lift = z - depth;
      if (lift > 0) this.draw(shadows, this.slateMeshes.shadow, { origin: [x + 2.2 * lift, y - 0.05 - 0.3 * lift, depth + 0.01], grow: [grow, grow, 1] }, [isOnBoard, lift, 0, cover]);
    }
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    const slates = this.light(this.hanging.slate, scene).sheet('prints', 0, this.prints);
    for (const { slot, place, grow, turn, cover } of poses) this.draw(slates, this.slateMeshes.slate, { origin: place, turn, grow: [grow, grow, grow] }, [slot, 0, 0, cover]);
    gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  }

  private drawMist(scene: Scene, { mist }: { mist: Sheet }) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, mist.frame); gl.viewport(0, 0, mist.width, mist.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    this.drawTools(scene);
    gl.colorMask(true, true, true, true);
    this.drawQuads(this.air.puff, this.puffs, scene);
  }

  private drawQuads(program: Program, { mesh }: Quads, scene: Scene) {
    const { gl } = this;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    this.light(program, scene);
    gl.bindVertexArray(mesh.form); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  private layMist({ mist }: { mist: Sheet }) {
    const { gl } = this;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
    this.misting.use().sheet('mist', 0, mist.texture).two('whole', this.width, this.height);
    gl.bindVertexArray(this.blank); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }

  private gather(dust: Airborne, time: number) {
    dust.grains.forEach((grain, index) => {
      const fade = Math.min(1, (1 - grain.age / grain.life) * (grain.isChunk ? 8 : 3)), [sx, sy] = grain.speed;
      const pace = grain.isDown ? 0 : Math.hypot(sx, sy), isMoving = pace > 0.2, wx = isMoving ? sx / pace : 1, wy = isMoving ? sy / pace : 0;
      const long = grain.size * 1.35 + pace * blur * 0.5, thin = Math.min(1, 0.45 + 0.55 * grain.size / long);
      const wide = grain.size * (0.42 + 0.78 * Math.min(1, grain.size * 2.4 / long));
      this.grains.add(grain.place, [wx * long, wy * long], [-wy * wide, wx * wide], grain.tint, fade * thin, index % 23);
    });
    for (const mote of dust.motes) this.grains.add(mote.place, [mote.size, 0], [0, mote.size], mote.tint, 0.35 + 0.25 * Math.sin(time * 0.6 + mote.age * 3));
    for (const puff of dust.puffs) {
      const left = 1 - puff.age / puff.life, fade = Math.min(1, puff.age * 18) * left * left, turn = puff.seed * 1.7 + puff.age * 0.25;
      const c = Math.cos(turn) * puff.size * 1.7, s = Math.sin(turn) * puff.size * 1.7;
      this.puffs.add(puff.place, [c, s], [-s, c], puff.tint, puff.density * fade * 2, puff.seed);
    }
    this.grains.send(); this.puffs.send();
  }
}

