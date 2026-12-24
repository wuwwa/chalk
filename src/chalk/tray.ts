import { Chance, layout } from './layout';
import { eraserTool, makeOf } from './makes';

export interface Spot { tool: number; x: number; length: number; yaw: number; depth: number }
export interface Tray { spots: readonly Spot[]; inFront: readonly number[] }

const eraserGap = 0.1, stickGap = 0.075, shortest = 0.78, mostYaw = 0.1, mostDepth = 0.05;
const [white, yellow, orange, red, green, blue, purple] = [10, 11, 12, 13, 14, 15, 16];
const soft = { white: 20, yellow: 21, orange: 22, red: 23, green: 24, blue: 25, purple: 26, brown: 27 }, thin = { white: 30, yellow: 31, blue: 32 }, smooth = 40;

type Group = readonly [from: number, ...tools: number[]];

function laid(groups: readonly Group[], isEven: boolean): Spot[] {
  const random = new Chance(2207);
  return groups.flatMap(([from, ...tools]) => {
    let at = from;
    return tools.map((tool): Spot => {
      const make = makeOf(tool), isUsed = !!make && !isEven, length = make ? make.length * (isUsed ? random.range(shortest, 1) : 1) : layout.eraserHalf[0] * 2;
      const spot = { tool, x: at + length / 2, length, yaw: make ? random.range(-mostYaw, mostYaw) : 0, depth: make ? random.range(-mostDepth, mostDepth) : 0 };
      at += length + (make ? stickGap * random.range(0.6, 1.6) : eraserGap);
      return spot;
    });
  });
}

const tray = (front: Group, others: readonly Group[]): Tray => ({
  spots: [...laid([front], true), ...laid(others, false)], inFront: front.slice(1).filter(tool => tool !== eraserTool),
});

export const writingTray = tray([-2.1, eraserTool, white, yellow, red, blue, green, smooth], [
  [-10.4, white, thin.white, yellow, eraserTool, blue, red],
  [-6.3, eraserTool, white, orange, purple, thin.white, thin.yellow, thin.blue],
  [2.95, soft.white, soft.yellow, soft.orange, soft.red, soft.green, soft.blue, eraserTool],
  [7.1, white, yellow, red, smooth, eraserTool, white, blue],
]);
export const colouringTray = tray([-2.75, eraserTool, soft.red, soft.orange, soft.yellow, soft.green, soft.blue, soft.purple, soft.brown, soft.white], [
  [-10.2, soft.red, soft.yellow, eraserTool, white, blue, soft.green],
  [-6.2, eraserTool, smooth, thin.white, thin.yellow, thin.blue],
  [3.05, white, yellow, orange, red, green, blue, purple],
  [7.3, eraserTool, soft.white, soft.blue, white, thin.white, red],
]);

export const mostSticks = 40, mostErasers = 6;
export const makesOn = ({ spots }: Tray) => [...new Set(spots.flatMap(({ tool }) => makeOf(tool) ?? []))];
