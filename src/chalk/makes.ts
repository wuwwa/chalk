import type { Place } from './layout';

export type Kind = 'plain' | 'soft' | 'thin' | 'smooth';
export interface ChalkMake {
  name: string; kind: Kind; colour: Place; length: number; radius: number; mark: number;
  silk: number; grit: number; hush: number; ring: number; tilts: boolean; kin: number | null;
}

type Substance = Pick<ChalkMake, 'kind' | 'length' | 'radius' | 'mark' | 'silk' | 'grit' | 'hush' | 'ring'>;
const plain: Substance = { kind: 'plain', length: 0.46, radius: 0.088, mark: 0.088, silk: 0, grit: 1, hush: 0, ring: 1 };
const soft: Substance = { kind: 'soft', length: 0.44, radius: 0.15, mark: 0.21, silk: 0, grit: 0.3, hush: 0.45, ring: 1.5 };
const thin: Substance = { kind: 'thin', length: 0.62, radius: 0.052, mark: 0.036, silk: 0, grit: 0.35, hush: 0, ring: 0.62 };
const smooth: Substance = { kind: 'smooth', length: 0.8, radius: 0.112, mark: 0.112, silk: 1, grit: 0, hush: 1, ring: 1 };

const white: Place = [0.88, 0.87, 0.83], cream: Place = [0.97, 0.955, 0.90], yellow: Place = [0.90, 0.70, 0.22], orange: Place = [0.90, 0.46, 0.15], red: Place = [0.86, 0.33, 0.30];
const green: Place = [0.36, 0.62, 0.30], blue: Place = [0.27, 0.52, 0.78], purple: Place = [0.40, 0.24, 0.88];
const rich = { yellow: [0.97, 0.76, 0.19], orange: [0.93, 0.42, 0.08], red: [0.84, 0.21, 0.19], green: [0.20, 0.57, 0.27], blue: [0.13, 0.40, 0.88], purple: [0.33, 0.14, 0.88], brown: [0.27, 0.155, 0.095] } satisfies Record<string, Place>;

const make = (name: string, substance: Substance, colour: Place, more: Partial<ChalkMake> = {}): ChalkMake => ({ name, ...substance, colour, tilts: false, kin: null, ...more });
const former = (name: string, substance: Substance, colour: Place, kin: number) => make(name, substance, colour, { tilts: true, kin });

export const eraserTool = 5, plainWhite = 10, softRed = 23, formerSmooth = 4, formerGreen = 6;
export const smoothWhite = make('Smooth white', smooth, cream, { length: 0.84 });

const makes: ReadonlyMap<number, ChalkMake> = new Map([
  [0, former('White', plain, white, 10)], [1, former('Yellow', plain, yellow, 11)], [2, former('Red', plain, red, 13)], [3, former('Blue', plain, blue, 15)],
  [formerSmooth, { ...smoothWhite, tilts: true, kin: 40 }], [formerGreen, former('Green', plain, green, 14)],
  [plainWhite, make('White', plain, white, { length: 0.66 })], [11, make('Yellow', plain, yellow)], [12, make('Orange', plain, orange)], [13, make('Red', plain, red)],
  [14, make('Green', plain, green)], [15, make('Blue', plain, blue)], [16, make('Purple', plain, purple)],
  [20, make('Soft white', soft, white)], [21, make('Soft yellow', soft, rich.yellow)], [22, make('Soft orange', soft, rich.orange)], [softRed, make('Soft red', soft, rich.red)],
  [24, make('Soft green', soft, rich.green)], [25, make('Soft blue', soft, rich.blue)], [26, make('Soft purple', soft, rich.purple)], [27, make('Soft brown', soft, rich.brown)],
  [30, make('Thin white', thin, white)], [31, make('Thin yellow', thin, yellow)], [32, make('Thin blue', thin, blue)],
  [40, smoothWhite],
]);

export const makeOf = (tool: number) => makes.get(tool);
export const isTool = (tool: number) => tool === eraserTool || makes.has(tool);
export const nameOf = (tool: number) => makes.get(tool)?.name ?? 'Eraser';
export const onTray = (tool: number) => makes.get(tool)?.kin ?? tool;
