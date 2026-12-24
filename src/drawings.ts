import { eraserTool, formerGreen, formerSmooth } from './chalk/makes';
import { pages, type Page } from './chalk/pages';
import { slotsInOrder } from './chalk/slates';
import type { Stroke } from './chalk/strokes';
import { unpack } from './letter';
import { glimpse } from './storage';

const patience = 1500;

export interface Drawing { page: Page; slot: number; strokes: readonly Stroke[] }

export const shelfOf = ({ name }: Page) => `chalk ${name}`;
const slots = slotsInOrder(pages.length);
export const slotOf = (page: Page) => slots[pages.indexOf(page)];

export const withFormerGreen = (strokes: readonly Stroke[]) => strokes.map(stroke => stroke.tool === formerSmooth ? { ...stroke, tool: formerGreen } : stroke);

async function colouringOn(page: Page): Promise<Stroke[]> {
  const stored = await Promise.race([glimpse(shelfOf(page), 'board', 'strokes'), new Promise<undefined>(done => { setTimeout(done, patience); })]);
  return stored instanceof Uint8Array ? withFormerGreen(unpack(stored)) : [];
}

export function drawingsBeside(current: Page): Promise<Drawing[]> {
  return Promise.all(pages.filter(page => page !== current).map(async page => ({ page, slot: slotOf(page), strokes: await colouringOn(page).catch(() => []) })));
}

const isColoured = ({ strokes }: Drawing) => strokes.some(({ tool }) => tool !== eraserTool);

export function nextAfter(current: Page, drawings: readonly Drawing[]): Page {
  const at = pages.indexOf(current), turnOf = ({ page }: Drawing) => (pages.indexOf(page) - at + pages.length) % pages.length;
  const inTurn = [...drawings].sort((a, b) => turnOf(a) - turnOf(b));
  return (inTurn.find(drawing => !isColoured(drawing)) ?? inTurn[0])?.page ?? pages[(at + 1) % pages.length];
}
