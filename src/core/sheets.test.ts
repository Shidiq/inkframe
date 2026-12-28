import { expect, it } from 'vitest';
import { type Scene, type Stroke, newInfiniteScene, newScene } from './scene';
import { sheetsOf } from './sheets';

const line = (minY: number, maxY: number): Stroke =>
	({ tool: 'line', color: '#000000', size: 0, samples: [{ x: 10, y: minY, pressure: 0 }, { x: 10, y: maxY, pressure: 0 }] });
const page = (height: number, ...strokes: Stroke[]): Scene => ({ ...newScene(), height, strokes });
const ends = (scene: Scene) => sheetsOf(scene).areas.map(({ y, height }) => y + height);
/** The length of an A4 sheet on a page 768 wide. */
const A4 = 1086;

it('keeps a short page and a canvas at their own size', () => {
	expect(sheetsOf(newScene())).toEqual({ size: { width: 576, height: 384 }, scale: 0.75, areas: [{ x: 0, y: 0, width: 768, height: 512 }] });
	const frame = { x: -50, y: 20, width: 400, height: 40_000 };
	const { size, areas } = sheetsOf({ ...newInfiniteScene(), frame });
	expect(areas).toEqual([frame]);
	expect(size.height).toBe(14_400);
});

it('leaves out sheets below the last ink', () => {
	expect(ends(page(4000, line(10, 1000)))).toEqual([A4]);
	expect(ends(page(4000))).toEqual([A4]);
});

it('cuts at the end of a sheet when nothing is there', () => {
	expect(ends(page(1600, line(10, 1000), line(1100, 1200)))).toEqual([A4, 1600]);
});

it('cuts in the middle of the lowest gap', () => {
	expect(ends(page(1600, line(900, 1000), line(1020, 1200)))).toEqual([1010, 1600]);
});

it('may cut highlighter to keep the sheet full', () => {
	const marker: Stroke = { ...line(900, 1200), tool: 'highlighter' };
	expect(ends(page(1600, line(900, 1000), marker, line(1020, 1200)))).toEqual([1010, 1600]);
	expect(ends(page(1600, marker))).toEqual([A4, 1600]);
});

it('cuts through as few strokes as it can when there is no gap', () => {
	const [first, second] = ends(page(1600, line(0, 1500), line(900, 1000), line(1020, 1200)));
	expect(first).toBe(1010);
	expect(second).toBe(1600);
});

it('covers a tall drawing without holes or repeats', () => {
	const { areas } = sheetsOf(page(9000, line(0, 8900)));
	expect(areas).toHaveLength(9);
	areas.forEach(({ y }, i) => expect(y).toBe(i === 0 ? 0 : (areas[i - 1]?.y ?? 0) + (areas[i - 1]?.height ?? 0)));
	expect(areas[8]).toMatchObject({ y: A4 * 8, height: 9000 - A4 * 8 });
});
