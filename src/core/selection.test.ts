import { describe, expect, it } from 'vitest';
import { gripAt } from './frame';
import { type Scene, type Stroke, newInfiniteScene, newScene, parseScene, sceneArea, serializeScene } from './scene';
import { moveWithin, replaceStrokes, scaleWithin, selectionArea, strokeAt, strokesInside, transformStroke } from './selection';

const line = (points: [number, number][], tool: Stroke['tool'] = 'pen'): Stroke =>
	({ tool, color: '#000000', size: 4, samples: points.map(([x, y]) => ({ x, y, pressure: 0.5 })) });
const box = (x: number, y: number, size: number) => [{ x, y }, { x: x + size, y }, { x: x + size, y: y + size }, { x, y: y + size }];
const page = (...strokes: Stroke[]): Scene => ({ ...newScene(), strokes });
const canvas = (...strokes: Stroke[]): Scene => ({ ...newInfiniteScene(), strokes });

describe('strokesInside', () => {
	const inside = line([[10, 10], [20, 20]]);
	const outside = line([[200, 10], [220, 20]]);

	it('takes what the loop surrounds', () => {
		expect(strokesInside([inside, outside], box(0, 0, 50))).toEqual([inside]);
	});

	it('takes a stroke that mostly lies inside and leaves one that only reaches in', () => {
		const mostly = line([[10, 30], [20, 30], [30, 30], [90, 30]]);
		const barely = line([[40, 40], [60, 40], [80, 40], [90, 40]]);
		expect(strokesInside([mostly, barely], box(0, 0, 50))).toEqual([mostly]);
	});

	it('works for a loop drawn the other way round, or twice', () => {
		const loop = box(0, 0, 50);
		expect(strokesInside([inside], [...loop].reverse())).toEqual([inside]);
		expect(strokesInside([inside], [...loop, ...loop])).toEqual([inside]);
	});
});

describe('strokeAt', () => {
	it('finds the ink under a tap, the top one first', () => {
		const below = line([[0, 0], [100, 0]]);
		const above = line([[50, -50], [50, 50]]);
		expect(strokeAt([below, above], { x: 51, y: 1 }, 5)).toBe(above);
		expect(strokeAt([below, above], { x: 10, y: 3 }, 5)).toBe(below);
		expect(strokeAt([below, above], { x: 10, y: 30 }, 5)).toBeNull();
	});

	it('prefers the pen to a highlighter, which is painted under it', () => {
		const pen = line([[0, 0], [100, 0]]);
		const marker = line([[0, 0], [100, 0]], 'highlighter');
		expect(strokeAt([pen, marker], { x: 50, y: 0 }, 5)).toBe(pen);
	});
});

describe('moving', () => {
	it('shifts every sample and nothing else', () => {
		const stroke = line([[10, 10], [20.3, 30]]);
		const moved = transformStroke(stroke, moveWithin(canvas(stroke), [stroke], -100.04, 5));
		expect(moved).toEqual(line([[-90, 15], [-79.7, 35]]));
	});

	it('stops at the sides and the top of a page', () => {
		const stroke = line([[10, 10], [700, 30]]);
		expect(moveWithin(page(stroke), [stroke], 500, -500)).toEqual({ x: 68, y: -10, scale: 1 });
		expect(moveWithin(page(stroke), [stroke], -500, 9000)).toEqual({ x: -10, y: 9000, scale: 1 });
	});
});

describe('scaling', () => {
	const stroke = line([[104, 104], [196, 146]]);
	const area = selectionArea([stroke])!;
	const corner = (x: number, y: number) => gripAt(area, { x, y }, 10)!;

	it('surrounds the ink with its thickness', () => {
		expect(area).toEqual({ x: 100, y: 100, width: 100, height: 50 });
	});

	it('doubles the ink from the opposite corner, including its thickness', () => {
		const scaled = transformStroke(stroke, scaleWithin(canvas(stroke), [stroke], area, corner(200, 150), 100, 50));
		expect(scaled.size).toBe(8);
		expect(scaled.samples.map(({ x, y }) => [x, y])).toEqual([[108, 108], [292, 192]]);
	});

	it('keeps the lower right corner still when the upper left is dragged', () => {
		const scaled = transformStroke(stroke, scaleWithin(canvas(stroke), [stroke], area, corner(100, 100), 50, 25));
		expect(scaled.samples.map(({ x, y }) => [x, y])).toEqual([[152, 127], [198, 148]]);
	});

	it('never turns the ink inside out', () => {
		expect(scaleWithin(canvas(stroke), [stroke], area, corner(200, 150), -900, -900).scale).toBeGreaterThan(0);
	});

	it('keeps ink at the very edge on the page when it shrinks', () => {
		const edge = line([[1, 1], [100, 50]]);
		const at = selectionArea([edge])!;
		const grip = gripAt(at, { x: at.x + at.width, y: at.y + at.height }, 10)!;
		const [first] = transformStroke(edge, scaleWithin(page(edge), [edge], at, grip, -90, -45)).samples;
		expect(first!.x).toBeGreaterThanOrEqual(0);
		expect(first!.y).toBeGreaterThanOrEqual(0);
	});

	it('stops where the ink would leave the page', () => {
		for (const [x, y, dx, dy] of [[200, 150, 9000, 4500], [100, 100, -9000, -4500], [100, 150, -9000, 4500]] as const) {
			const scaled = transformStroke(stroke, scaleWithin(page(stroke), [stroke], area, corner(x, y), dx, dy));
			for (const sample of scaled.samples) {
				expect(sample.x).toBeGreaterThanOrEqual(0);
				expect(sample.x).toBeLessThanOrEqual(768);
				expect(sample.y).toBeGreaterThanOrEqual(0);
			}
			expect(scaled.size).toBeGreaterThan(5);
		}
	});
});

describe('replaceStrokes', () => {
	const [a, b, c] = [line([[1, 1]]), line([[2, 2]]), line([[3, 3]])];

	it('keeps the order in which the ink lies on top of each other', () => {
		const next = line([[9, 9]]);
		expect(replaceStrokes(canvas(a, b, c), new Map([[b, next]])).strokes).toEqual([a, next, c]);
	});

	it('grows a page for ink moved to the bottom, and saves what it shows', () => {
		const low = transformStroke(a, moveWithin(page(a, b), [a], 0.123, 3000));
		const scene = replaceStrokes(page(a, b), new Map([[a, low]]));
		expect(sceneArea(scene).height).toBeGreaterThan(3001);
		expect(parseScene(JSON.parse(serializeScene(scene)))).toEqual({ ok: true, scene });
	});
});
