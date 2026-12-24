import type { Dab } from './trace';
import type { Pair } from './layout';
import { ChalkLine } from './line';
import { smoothWhite } from './makes';
import { balloon } from './pages/balloon';
import { cat } from './pages/cat';
import { digger } from './pages/digger';
import { dinosaur } from './pages/dinosaur';
import { finished } from './pages/drawing';
import { fish } from './pages/fish';
import { house } from './pages/house';
import { owl } from './pages/owl';
import { unicorn } from './pages/unicorn';

export interface Page { name: string; low: Pair; high: Pair; lines: readonly Pair[][] }

const press = 0.5, wobble = 0.014;

function page(name: string, draw: () => Pair[][]): Page {
  let lines: Pair[][] | null = null;
  return { name, low: [-2.6, -2.6], high: [2.6, 4.4], get lines() { return lines ??= finished(draw()); } };
}
export const pages: readonly Page[] = [
  page('balloon', balloon), page('fish', fish), page('owl', owl), page('house', house),
  page('dinosaur', dinosaur), page('digger', digger), page('unicorn', unicorn), page('cat', cat),
];

const unsteady = ([x, y]: Pair): Pair => [x + wobble * Math.sin(y * 3.1 + x), y + wobble * Math.sin(x * 2.7 + y * 1.7)];

export function dabsOf({ lines }: Page): Dab[] {
  return lines.flatMap((line, index) => {
    const [first, ...rest] = line.map(unsteady), drawn = new ChalkLine(first, index * 7.3, press, smoothWhite);
    return [...rest.flatMap(place => drawn.follow(place, 4, press, 1)), ...drawn.finish()];
  });
}
