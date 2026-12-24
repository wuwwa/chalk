import { layout, type Pair, type Place } from './layout';
import { curve, RoomBar, RoomMesh, type Posed } from './room-mesh';
import { add } from './vectors';

export { RoomBar } from './room-mesh';
export interface RoomBlock { centre: Place; halves: Place; yaw: number }
export const bake = { corner: { x: -12.8, y: -0.2 }, reach: { x: 25.6, y: 36 } };

const posed = (origin: Place, yaw: number): Posed => ([x, y, z]) =>
  add(origin, [Math.cos(yaw) * x + Math.sin(yaw) * z, y, Math.cos(yaw) * z - Math.sin(yaw) * x]);
const bothSides = <T>(make: (side: number) => T) => [-1, 1].map(make);
const span = <T>(count: number, make: (step: number) => T) => Array.from({ length: count + 1 }, (_, step) => make(step));

const chairYaw = -0.72, seatTop = 3;
const chairPose = posed([8.4, layout.floorHeight, 6], chairYaw);
const legs = bothSides(side => new RoomBar(curve([[side * 1.36, 0, 1.36], [side * 1.16, 1.5, 1.08], [side, 2.82, 0.86]], 8), [[0.085, 0.085], [0.13, 0.13], [0.15, 0.15]]));
const posts = bothSides(side => new RoomBar(curve([[side * 1.24, 0, -1.72], [side * 1.14, 1.5, -1.26], [side * 1.12, 2.9, -1.12], [side * 1.17, 4.2, -1.38], [side * 1.2, 4.86, -1.64]], 16),
  [[0.09, 0.10], [0.13, 0.16], [0.14, 0.18], [0.11, 0.12], [0.08, 0.08]]));
const bow = (share: number) => -0.42 * (1 - share * share);

function rail(height: number, depth: number, reach: number, [wide, tall]: Pair) {
  const path = span(14, (step): Place => {
    const share = step / 7 - 1;
    return [share * reach, height + 0.10 * (1 - share * share), depth + bow(share)];
  });
  return new RoomBar(path, [0.72, 1, 1.1, 1, 0.72].map((grow): Pair => [wide * grow, tall]), { across: [0, 1, -0.32], round: 0.75 });
}

const rails = [rail(5.02, -1.72, 1.46, [0.40, 0.125]), rail(3.52, -1.2, 1.1, [0.15, 0.07])];
const slats = [-0.62, -0.21, 0.21, 0.62].map(share => {
  const low: Place = [share * 1.1, 3.56, -1.2 + bow(share)], high: Place = [share * 1.22, 4.78, -1.60 + bow(share)];
  return new RoomBar(curve([low, [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, (low[2] + high[2]) / 2 + 0.07], high], 6), [[0.13, 0.04]], { round: 0.8 });
});
const stretcher = (path: Place[]) => new RoomBar(path, [[0.06, 0.06], [0.09, 0.09], [0.06, 0.06]], { across: [0, 1, 0] });
const stretchers = [
  ...bothSides(side => stretcher([[side * 1.2, 1.15, 1.13], [side * 1.2, 1.2, 0], [side * 1.18, 1.25, -1.36]])),
  stretcher([[-1.22, 1.2, 0], [0, 1.2, 0], [1.22, 1.2, 0]]),
  stretcher([[-1.13, 1.75, 1.05], [0, 1.75, 1.05], [1.13, 1.75, 1.05]]),
];

export const chair = {
  world: chairPose,
  bars: [...legs, ...posts, ...rails, ...slats, ...stretchers],
  seat: { centre: chairPose([0, seatTop - 0.12, 0]), halves: [1.4, 0.12, 1.3], yaw: chairYaw } as RoomBlock,
  feet: [...legs, ...posts].map(bar => chairPose(bar.path[0])),
};

const deskYaw = 0.2, lean = 0.12, halfWidth = 2.1, halfDepth = 1.45;
const deskPose = posed([-3.7, layout.floorHeight, 29.4], deskYaw);
const deskFrame = (side: number) => {
  const x = side * (halfWidth - 0.2);
  return new RoomBar(curve([[x * 1.05, 0.08, 1.5], [x * 1.02, 2.2, 1.27], [x, 3.75, 1.12], [x, 4.02, 0.85], [x, 4.04, 0], [x, 4.02, -0.85], [x, 3.75, -1.12], [x * 1.02, 2.2, -1.27], [x * 1.05, 0.08, -1.5]], 40),
    [[0.1, 0.1]], { skin: 'steel' });
};
const deskCorners: Place[] = [[-2, 0, 1.5], [2, 0, 1.5], [-2, 0, -1.5], [2, 0, -1.5]];

export const desk = {
  world: deskPose,
  bars: [...bothSides(deskFrame), new RoomBar([[-1.92, 1.1, -1.38], [1.92, 1.1, -1.38]], [[0.08, 0.08]], { across: [0, 1, 0], skin: 'steel' })],
  tray: { centre: deskPose([0, 4.62, 0]), halves: [halfWidth, 0.44, halfDepth], yaw: deskYaw } as RoomBlock,
  feet: deskCorners.map(deskPose),
};

export const lamp = { drop: 3, radius: 1.2, pivots: [[-6, layout.ceilingHeight, 14], [6, layout.ceilingHeight, 14]] as Place[] };

function buildDesk(mesh: RoomMesh) {
  const pose = deskPose;
  for (const bar of desk.bars) mesh.sweep(bar, pose);
  mesh.box([0, 5.04, 0], [halfWidth + 0.08, 0.085, halfDepth + 0.1], 'deskWood', { lean: -lean, edge: 0.55, pose });
  mesh.box([0, 4.2, 0], [halfWidth - 0.06, 0.05, halfDepth - 0.06], 'hollow', { lean: -lean, pose });
  mesh.box([0, 4.62, -halfDepth + 0.1], [halfWidth - 0.06, 0.4, 0.05], 'hollow', { pose });
  for (const side of [-1, 1]) mesh.box([side * (halfWidth - 0.05), 4.55, 0], [0.065, 0.42, halfDepth], 'deskWood', { lean: -lean, pose });
  for (const [x, y, z] of deskCorners) mesh.sweep(new RoomBar([[x * 0.997, y, z], [x * 0.997, y + 0.26, z]], [[0.14, 0.14]], { skin: 'enamel' }), pose);
}

function buildFittings(mesh: RoomMesh) {
  const { wallDepth: wall, floorHeight, ceilingHeight } = layout, clock: Place = [0, 8, wall], out: Place = [0, 0, 1], side: Place = [1, 0, 0];
  mesh.turned([[1.0, 0], [1.03, 0.04], [1.03, 0.2], [1.0, 0.26], [0.955, 0.27], [0.93, 0.24], [0.925, 0.13]], clock, out, side, 72, 'enamel');
  mesh.turned([[0, 0], [0.97, 0], [0.97, 0.14], [0, 0.14]], clock, out, side, 72, 'clockFace');
  mesh.box([0, floorHeight + 0.4, wall + 0.09], [20, 0.4, 0.09], 'skirting', { edge: 0.6 });
  mesh.box([0, ceilingHeight - 0.14, wall + 0.12], [20, 0.16, 0.14], 'plaster', { edge: 0.9 });
  for (const pivot of lamp.pivots) mesh.turned([[0, 0], [0.42, 0], [0.42, -0.05], [0.30, -0.16], [0.10, -0.24], [0, -0.24]], pivot, [0, 1, 0], side, 28, 'brass');
}

export function furniture() {
  const mesh = new RoomMesh();
  for (const bar of chair.bars) mesh.sweep(bar, chairPose);
  mesh.seat(2.75, 2.7, seatTop, 0.24, 'chairWood', chairPose);
  buildDesk(mesh); buildFittings(mesh);
  return mesh.shape;
}

export function lampShape() {
  const mesh = new RoomMesh(), neck = lamp.radius - lamp.drop;
  mesh.sweep(new RoomBar([[0, 0, 0], [0, neck + 0.05, 0]], [[0.045, 0.045]], { skin: 'brass' }));
  mesh.turned([[0, 0.30], [0.12, 0.30], [0.17, 0.20], [0.36, 0.08], [0.40, -0.08], [0, -0.08]], [0, neck, 0], [0, 1, 0], [1, 0, 0], 32, 'brass');
  mesh.turned(span(30, (step): Pair => [Math.sin(step / 30 * Math.PI) * lamp.radius, Math.cos(step / 30 * Math.PI) * lamp.radius]), [0, -lamp.drop, 0], [0, 1, 0], [1, 0, 0], 56, 'glass');
  return mesh.shape;
}
