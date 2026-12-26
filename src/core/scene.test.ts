import { describe, expect, it } from 'vitest';
import { type InfiniteScene, type PageScene, type Stroke, addStroke, fitsPage, newInfiniteScene, newScene, parseScene, sceneArea, serializeScene, toInfinite, toPage } from './scene';

const stroke = (y: number): Stroke => ({ tool: 'pen', color: '#000000', size: 3, samples: [{ x: 10, y, pressure: 0.5 }, { x: 20.3, y, pressure: 0.61 }] });
const valid = () => JSON.parse(serializeScene({ ...newScene(), strokes: [stroke(10)] })) as Record<string, unknown>;

describe('addStroke', () => {
	it('keeps the height while the ink is far from the bottom', () => {
		const scene = newScene();
		expect(sceneArea(addStroke(scene, stroke(100))).height).toBe(scene.height);
	});

	it('grows the page when the ink nears the bottom', () => {
		const scene = newScene();
		const next = addStroke(scene, stroke(scene.height - 20));
		expect(sceneArea(next).height).toBeGreaterThan(scene.height + 100);
		expect(scene.strokes).toHaveLength(0);
	});

	it('covers ink drawn far below the page', () => {
		expect(sceneArea(addStroke(newScene(), stroke(5000))).height).toBeGreaterThan(5000);
	});
});

describe('parseScene', () => {
	it('accepts its own output', () => {
		expect(parseScene(valid())).toEqual({ ok: true, scene: { ...newScene(), strokes: [stroke(10)] } });
	});

	it('reports a newer schema separately', () => {
		expect(parseScene({ ...valid(), schemaVersion: 6, strokes: 'different' })).toEqual({ ok: false, reason: 'newer' });
	});

	it.each([
		['no version', { schemaVersion: undefined }],
		['unknown mode', { mode: 'other' }],
		['unknown background', { background: 'stars' }],
		['a width that is not a number', { width: '768' }],
		['a negative height', { height: -1 }],
		['strokes that are not a list', { strokes: {} }],
		['a colour that could inject markup', { strokes: [{ t: 'pen', c: '"/><script>', s: 3, p: [1, 1, 1] }] }],
		['an incomplete sample', { strokes: [{ t: 'pen', c: '#000000', s: 3, p: [1, 1] }] }],
		['a sample that is not a number', { strokes: [{ t: 'pen', c: '#000000', s: 3, p: [1, null, 1] }] }],
	])('rejects %s', (_name, change) => {
		expect(parseScene({ ...valid(), ...change })).toEqual({ ok: false, reason: 'corrupt' });
	});
});

const line = (...points: [number, number][]): Stroke => ({ tool: 'pen', color: '#000000', size: 4, samples: points.map(([x, y]) => ({ x, y, pressure: 0.5 })) });
const canvas = (...strokes: Stroke[]): InfiniteScene => ({ ...newInfiniteScene(), strokes });

describe('infinite canvas', () => {
	it('survives being saved, with and without its own frame', () => {
		const scene = canvas(line([-500.5, -20], [900, 4000.3]));
		for (const frame of [null, { x: -40, y: 12, width: 300, height: 200 }]) {
			expect(parseScene(JSON.parse(serializeScene({ ...scene, frame })))).toEqual({ ok: true, scene: { ...scene, frame } });
		}
	});

	it('is a newer schema than a page, so that older versions of the plugin only show it', () => {
		const version = (json: string) => (JSON.parse(json) as { schemaVersion: number }).schemaVersion;
		expect(version(serializeScene(newScene()))).toBe(1);
		expect(version(serializeScene(newInfiniteScene()))).toBe(2);
	});

	it.each([[{ x: 0, y: 0, width: 0, height: 5 }], [{ x: '0', y: 0, width: 5, height: 5 }], ['frame'], [undefined]])('rejects the frame %j', (frame) => {
		const data = JSON.parse(serializeScene(newInfiniteScene())) as Record<string, unknown>;
		expect(parseScene({ ...data, frame })).toEqual({ ok: false, reason: 'corrupt' });
	});

	it('shows all ink plus a margin until a frame is set', () => {
		const area = sceneArea(canvas(line([-100, 50], [300, 60]), line([0, 400])));
		expect(area.x).toBeLessThan(-110);
		expect(area.x + area.width).toBeGreaterThan(310);
		expect(area.y).toBeLessThan(40);
		expect(area.y + area.height).toBeGreaterThan(410);
		expect(area.width).toBeLessThan(500);
	});

	it('shows the frame once it is set, wherever the ink is', () => {
		const frame = { x: 5, y: 6, width: 100, height: 90 };
		expect(sceneArea({ ...canvas(line([900, 900])), frame })).toEqual(frame);
	});

	it('has a usable area while empty', () => {
		expect(sceneArea(newInfiniteScene())).toEqual({ x: 0, y: 0, width: 768, height: 512 });
	});

	it('does not grow or move when ink is added', () => {
		const frame = { x: 0, y: 0, width: 100, height: 100 };
		expect(addStroke({ ...newInfiniteScene(), frame }, stroke(5000))).toEqual({ ...newInfiniteScene(), frame, strokes: [stroke(5000)] });
	});
});

describe('converting', () => {
	it('turns the page edges into the frame and keeps the ink', () => {
		const page = { ...newScene(), background: 'grid' as const, strokes: [stroke(10)] };
		expect(toInfinite(page)).toEqual({ mode: 'infinite', background: 'grid', strokes: page.strokes, frame: { x: 0, y: 0, width: 768, height: 512 } });
	});

	it('gives the same page back', () => {
		const page = addStroke(newScene(), line([0, 20], [768, 500]));
		expect(toPage(toInfinite(page as PageScene))).toEqual(page);
	});

	it('moves ink that lies beside or above the page without changing its size', () => {
		const page = toPage(canvas(line([-300, -90], [100, 20])));
		expect(page.strokes[0]?.size).toBe(4);
		const [a, b] = page.strokes[0]?.samples ?? [];
		expect(a?.x).toBeGreaterThanOrEqual(0);
		expect(a?.y).toBeGreaterThanOrEqual(0);
		expect([b!.x - a!.x, b!.y - a!.y]).toEqual([400, 110]);
	});

	it('does not leave a long empty page above ink that lies far down', () => {
		expect(sceneArea(toPage(canvas(line([10, 9000], [20, 9010])))).height).toBeLessThan(600);
	});

	it('scales wider ink to the page, with nothing cut off', () => {
		const wide = canvas(line([-1000, 0], [2072, 1000]));
		expect(fitsPage(wide)).toBe(false);
		const page = toPage(wide);
		expect(page.width).toBe(768);
		expect(page.strokes[0]?.size).toBe(1);
		expect(page.strokes[0]?.samples.map(({ x }) => x)).toEqual([0, 768]);
		expect(page.height).toBeGreaterThan(250);
		expect(parseScene(JSON.parse(serializeScene(page)))).toEqual({ ok: true, scene: page });
	});

	it('knows when no scaling is needed', () => {
		expect(fitsPage(canvas(line([5000, 0], [5768, 0])))).toBe(true);
		expect(fitsPage(newInfiniteScene())).toBe(true);
	});
});
