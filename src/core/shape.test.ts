// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BrushChoice } from '../brushes';
import { hitsStroke } from './eraser';
import { decodeInkSvg, encodeInkSvg } from './ink-svg';
import { type Scene, type Stroke, boundsOf, newInfiniteScene, newScene, parseScene, serializeScene, toPage } from './scene';
import { strokeAt, strokesInside, transformStroke } from './selection';
import { SHAPE_TOOLS, type ShapeTool, drawnShape, shapePath, trace } from './shape';

const shape = (tool: ShapeTool, from = [100, 100], to = [300, 200], size = 3): Stroke => ({
	tool, color: '#1d4ed8', size,
	samples: [from, to].map(([x = 0, y = 0]) => ({ x, y, pressure: 0 })),
});
const pen: Stroke = { tool: 'pen', color: '#000000', size: 3, samples: [{ x: 10, y: 10, pressure: 0.5 }, { x: 40, y: 20, pressure: 0.6 }] };
const loop = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const hits = (stroke: Stroke, x: number, y: number) => hitsStroke(stroke, { x, y }, { x, y }, 5);
const version = (scene: Scene) => (JSON.parse(serializeScene(scene)) as { schemaVersion: number }).schemaVersion;

describe('file', () => {
	it.each([newScene(), newInfiniteScene()])('returns identical shapes from a drawing in mode $mode', async (empty) => {
		const backwards = SHAPE_TOOLS.map((tool) => shape(tool, [250.3, 180.7], [20.1, 60.9], 5));
		const scene = { ...empty, strokes: [pen, ...SHAPE_TOOLS.map((tool) => shape(tool)), ...backwards] };
		expect(await decodeInkSvg(await encodeInkSvg(scene))).toEqual({ ok: true, scene });
	});

	it('is a newer schema only when it holds a shape, so older plugins still edit the rest', () => {
		expect(version({ ...newScene(), strokes: [pen] })).toBe(1);
		expect(version({ ...newInfiniteScene(), strokes: [pen] })).toBe(2);
		expect(version({ ...newScene(), strokes: [pen, shape('line')] })).toBe(3);
	});

	it('refuses a shape without exactly two points', () => {
		const data = JSON.parse(serializeScene({ ...newScene(), strokes: [shape('line')] })) as { strokes: { p: number[] }[] };
		data.strokes[0]?.p.push(1, 1, 0);
		expect(parseScene(data)).toEqual({ ok: false, reason: 'corrupt' });
	});

	it.each(SHAPE_TOOLS)('shows a %s as an outline in its colour and thickness', async (tool) => {
		const doc = new DOMParser().parseFromString(await encodeInkSvg({ ...newScene(), strokes: [shape(tool)] }), 'image/svg+xml');
		const path = doc.querySelector('g path');
		expect(path?.getAttribute('fill')).toBe('none');
		expect(path?.getAttribute('stroke')).toBe('#1d4ed8');
		// The group is scaled by 0.05.
		expect(path?.getAttribute('stroke-width')).toBe('60');
		expect(path?.getAttribute('d')).toMatch(/^M\d+ \d+[La]/);
	});

	it('keeps shapes and ink in the order they were drawn', async () => {
		const doc = new DOMParser().parseFromString(await encodeInkSvg({ ...newScene(), strokes: [pen, shape('line'), pen] }), 'image/svg+xml');
		expect([...doc.querySelectorAll('g path')].map((path) => path.getAttribute('fill'))).toEqual(['#000000', 'none', '#000000']);
	});
});

describe('outline', () => {
	it('draws an ellipse inside its corners, whichever way it was dragged', () => {
		expect(shapePath(shape('ellipse'))).toBe('M100 150a100 50 0 1 0 200 0a100 50 0 1 0 -200 0Z');
		expect(shapePath(shape('ellipse', [300, 200], [100, 100]))).toBe(shapePath(shape('ellipse')));
	});

	it('gives an arrow a head at its end that fits inside its bounds', () => {
		const arrow = shape('arrow', [0, 50], [100, 50]);
		const { minY, maxY } = boundsOf(arrow);
		const head = trace(arrow).filter(({ y }) => y !== 50);
		expect(head).toHaveLength(2);
		for (const { x, y } of head) {
			expect(x).toBeGreaterThan(80);
			expect(y - 1.5).toBeGreaterThanOrEqual(minY);
			expect(y + 1.5).toBeLessThanOrEqual(maxY);
		}
	});

	it('makes the head of a short arrow no longer than the arrow', () => {
		for (const { x } of trace(shape('arrow', [0, 0], [4, 0], 5))) expect(x).toBeGreaterThanOrEqual(0);
	});
});

describe('drawing', () => {
	const brush = { tool: 'rectangle', color: '#000000', size: 3 } as const;
	const path = [[0, 0], [30, 80], [50, 40]].map(([x = 0, y = 0]) => ({ x, y, pressure: 0.4 }));

	it('spans from where the pen went down to where it is now', () => {
		expect(drawnShape(brush, path, 5)).toEqual({ ...brush, samples: [{ x: 0, y: 0, pressure: 0 }, { x: 50, y: 40, pressure: 0 }] });
	});

	it('makes nothing of a tap', () => {
		expect(drawnShape(brush, path.slice(0, 1), 5)).toBeNull();
		expect(drawnShape(brush, [], 5)).toBeNull();
		expect(drawnShape(brush, [{ x: 0, y: 0, pressure: 0 }, { x: 3, y: 1, pressure: 0 }], 5)).toBeNull();
	});
});

describe('touching', () => {
	it('happens on the line, not in the empty middle', () => {
		for (const tool of ['rectangle', 'ellipse'] as const) {
			expect(hits(shape(tool), 200, 100)).toBe(true);
			expect(hits(shape(tool), 100, 150)).toBe(true);
			expect(hits(shape(tool), 200, 150)).toBe(false);
		}
		expect(hits(shape('rectangle'), 101, 101)).toBe(true);
		expect(hits(shape('ellipse'), 101, 101)).toBe(false);
	});

	it('puts a shape above highlighter for a tap', () => {
		const line = shape('line');
		const marker: Stroke = { ...pen, tool: 'highlighter', samples: line.samples };
		expect(strokeAt([line, marker], { x: 200, y: 150 }, 5)).toBe(line);
	});
});

describe('lasso', () => {
	it.each(SHAPE_TOOLS)('takes a %s it surrounds, and leaves one it only cuts into', (tool) => {
		const item = shape(tool);
		expect(strokesInside([item], loop(80, 80, 320, 220))).toEqual([item]);
		expect(strokesInside([item], loop(80, 80, 160, 220))).toEqual([]);
	});

	it('leaves a rectangle when the loop is drawn within it', () => {
		expect(strokesInside([shape('rectangle')], loop(120, 120, 280, 180))).toEqual([]);
	});

	it('moves and scales a shape like ink', () => {
		expect(transformStroke(shape('arrow'), { x: 10, y: -20, scale: 2 })).toEqual(shape('arrow', [210, 180], [610, 380], 6));
	});
});

it('shrinks shapes that are too wide for a page', () => {
	const page = toPage({ ...newInfiniteScene(), strokes: [shape('rectangle', [0, 0], [1536, 400], 4)] });
	expect(page.strokes).toEqual([shape('rectangle', [0, 0], [768, 200], 2)]);
});

describe('brush', () => {
	it('draws shapes with the colour and thickness of the pen, and keeps the shape when those change', () => {
		const brushes = new BrushChoice();
		brushes.select('highlighter');
		brushes.select('arrow');
		expect(brushes.brush).toEqual({ tool: 'arrow', color: '#000000', size: 3 });
		brushes.change({ color: '#c81e1e' });
		expect(brushes.brush).toEqual({ tool: 'arrow', color: '#c81e1e', size: 3 });
		brushes.select('eraser');
		brushes.change({ size: 5 });
		expect(brushes.brush).toEqual({ tool: 'pen', color: '#c81e1e', size: 5 });
	});
});
