// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hitsStroke } from './eraser';
import { chooseEncoding, fitWithin, placeImage } from './image';
import { decodeInkSvg, encodeInkSvg } from './ink-svg';
import { type Scene, type Stroke, boundsOf, newInfiniteScene, newScene, serializeScene, toPage } from './scene';
import { strokeAt, strokesInside, transformStroke } from './selection';
import { isBox } from './shape';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const JPEG = 'data:image/jpeg;base64,/9j/4AAQ';
const view = { x: 0, y: 0, width: 768, height: 600 };
const place = (source = PNG, size = { width: 300, height: 200 }, scene: Scene = newScene()) => placeImage(scene, source, size, view);
const pen: Stroke = { tool: 'pen', color: '#000000', size: 3, samples: [{ x: 380, y: 290, pressure: 0.5 }, { x: 400, y: 300, pressure: 0.6 }] };
const read = (text: string) => new DOMParser().parseFromString(text, 'image/svg+xml');

describe('fitWithin', () => {
	it('shrinks the longest side to the limit and never enlarges', () => {
		expect(fitWithin({ width: 4000, height: 3000 }, 1600)).toEqual({ width: 1600, height: 1200 });
		expect(fitWithin({ width: 1000, height: 6400 }, 1600)).toEqual({ width: 250, height: 1600 });
		expect(fitWithin({ width: 300, height: 200 }, 1600)).toEqual({ width: 300, height: 200 });
		expect(fitWithin({ width: 9000, height: 1 }, 1600)).toEqual({ width: 1600, height: 1 });
	});
});

describe('chooseEncoding', () => {
	it('takes the smaller file, but keeps transparency unless that is very large', () => {
		expect(chooseEncoding({ png: 100, jpeg: 200, transparent: false })).toBe('png');
		expect(chooseEncoding({ png: 900, jpeg: 200, transparent: false })).toBe('jpeg');
		expect(chooseEncoding({ png: 900, jpeg: 200, transparent: true })).toBe('png');
		expect(chooseEncoding({ png: 5_000_000, jpeg: 400_000, transparent: true })).toBe('jpeg');
	});
});

describe('placeImage', () => {
	it('puts an image in the middle of what is in view, in its own proportions', () => {
		const { minX, minY, maxX, maxY } = boundsOf(place());
		expect([minX, minY, maxX, maxY]).toEqual([234, 200, 534, 400]);
	});

	it('leaves room around a large image', () => {
		const { minX, maxX, minY, maxY } = boundsOf(place(PNG, { width: 1600, height: 1200 }));
		expect((maxX - minX) / (maxY - minY)).toBeCloseTo(4 / 3, 2);
		expect(maxX - minX).toBeLessThan(768 * 0.8);
		expect(maxY - minY).toBeLessThan(600 * 0.8);
	});

	it('stays on the page', () => {
		const item = placeImage(newScene(), PNG, { width: 300, height: 200 }, { x: 700, y: -500, width: 400, height: 400 });
		const { minX, maxX, minY } = boundsOf(item);
		expect([minX >= 0, maxX <= 768, minY >= 0]).toEqual([true, true, true]);
	});
});

describe('file', () => {
	it.each([newScene(), newInfiniteScene()])('returns identical images from a drawing in mode $mode', async (empty) => {
		const item = place(PNG, undefined, empty);
		const scene = { ...empty, strokes: [pen, item, place(JPEG, undefined, empty), transformStroke(item, { x: 5, y: 5, scale: 0.5 })] };
		expect(await decodeInkSvg(await encodeInkSvg(scene))).toEqual({ ok: true, scene });
	});

	it('shows each image where it lies, under notes placed later and all ink', async () => {
		const doc = read(await encodeInkSvg({ ...newScene(), strokes: [pen, place()] }));
		expect(doc.querySelector('g use')?.getAttribute('transform')).toBe('matrix(6000 0 0 4000 4680 4000)');
		expect([...doc.querySelectorAll('g > *')].map((node) => node.tagName)).toEqual(['use', 'path']);
	});

	it('holds an image once, however often it is used', async () => {
		const item = place();
		const text = await encodeInkSvg({ ...newScene(), strokes: [item, transformStroke(item, { x: 9, y: 9, scale: 1 })] });
		expect(text.split(PNG)).toHaveLength(2);
		expect(serializeScene({ ...newScene(), strokes: [item] })).not.toContain('base64');
	});

	it('keeps an image outside the frame without showing it', async () => {
		const scene = { ...newInfiniteScene(), frame: { x: 5000, y: 0, width: 100, height: 100 }, strokes: [place()] };
		const text = await encodeInkSvg(scene);
		expect(read(text).querySelector('use')).toBeNull();
		expect(await decodeInkSvg(text)).toEqual({ ok: true, scene });
	});

	it('is a newer schema only when it holds an image', () => {
		const version = (...strokes: Stroke[]) => (JSON.parse(serializeScene({ ...newScene(), strokes })) as { schemaVersion: number }).schemaVersion;
		expect([version(pen), version(place())]).toEqual([1, 5]);
	});

	it.each([
		['is missing', (text: string) => text.replace(/<defs>.*<\/defs>/, '')],
		['points elsewhere', (text: string) => text.replace(PNG, 'https://example.com/a.png')],
		['is not a plain image', (text: string) => text.replace(PNG, 'data:image/svg+xml;base64,AAAA')],
	])('is corrupt when an image %s', async (_name, damage) => {
		expect(await decodeInkSvg(damage(await encodeInkSvg({ ...newScene(), strokes: [place()] })))).toEqual({ ok: false, reason: 'corrupt' });
	});
});

describe('selecting', () => {
	it('finds an image by a tap anywhere on it, but ink on it first', () => {
		const item = place();
		expect(strokeAt([pen, item], { x: 250, y: 210 }, 5)).toBe(item);
		expect(strokeAt([pen, item], { x: 390, y: 295 }, 5)).toBe(pen);
		expect(hitsStroke(item, { x: 0, y: 0 }, { x: 0, y: 0 }, 5)).toBe(false);
	});

	it('takes an image with a loop around it, not with one on it', () => {
		const loop = (a: number, b: number, c: number, d: number) => [{ x: a, y: b }, { x: c, y: b }, { x: c, y: d }, { x: a, y: d }];
		expect(strokesInside([place(), pen], loop(200, 150, 600, 450))).toHaveLength(2);
		expect(strokesInside([place(), pen], loop(360, 270, 420, 320))).toEqual([pen]);
	});

	it('is safe from the eraser, like text', () => {
		expect((['image', 'text', 'note'] as const).every(isBox)).toBe(true);
		expect((['pen', 'highlighter', 'rectangle'] as const).some(isBox)).toBe(false);
	});
});

it('shrinks an image that is too wide for a page', () => {
	const wide = transformStroke(place(PNG, undefined, newInfiniteScene()), { x: 0, y: 0, scale: 5 });
	const page = toPage({ ...newInfiniteScene(), strokes: [wide] });
	const { minX, maxX } = boundsOf(page.strokes[0] ?? wide);
	expect([minX, maxX]).toEqual([0, 768]);
	expect(page.strokes[0]?.source).toBe(PNG);
});
