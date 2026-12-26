// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PALETTES } from '../brushes';
import { shownColor } from './dark';
import { decodeInkSvg, encodeInkSvg } from './ink-svg';
import { type Stroke, newInfiniteScene, newScene, serializeScene, toInfinite, toPage } from './scene';

const luminance = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
	.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
	.reduce((sum, value, i) => sum + value * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
const stroke = (tool: Stroke['tool'], color: string): Stroke => ({ tool, color, size: 3, samples: [{ x: 10, y: 10, pressure: 0 }, { x: 60, y: 60, pressure: 0 }], ...(tool === 'note' && { lines: ['a'] }) });

describe('ink on dark paper', () => {
	it.each(PALETTES.pen.colors)('has enough contrast in $name', ({ value }) => {
		const contrast = (luminance(shownColor('pen', value, true)) + 0.05) / (luminance('#1e1e1e') + 0.05);
		expect(contrast).toBeGreaterThan(4.5);
	});

	it('keeps the hue, and leaves light paper, highlighter and notes alone', () => {
		expect(shownColor('pen', '#000000', true)).toBe('#ebebeb');
		expect(shownColor('text', '#ff0000', true)).toBe('#ff6666');
		expect(shownColor('pen', '#000000', false)).toBe('#000000');
		expect(shownColor('highlighter', '#facc15', true)).toBe('#facc15');
		expect(shownColor('note', '#000000', true)).toBe('#000000');
	});
});

describe('transparent drawing', () => {
	const scene = { ...newScene(), background: 'lines' as const, transparent: true as const, strokes: [stroke('pen', '#1d4ed8'), stroke('arrow', '#c81e1e'), stroke('note', '#fef08a')] };

	it('has no paper and brings its dark colours', async () => {
		const doc = new DOMParser().parseFromString(await encodeInkSvg(scene), 'image/svg+xml');
		expect(doc.querySelector('parsererror')).toBeNull();
		expect(doc.querySelector('rect')).toBeNull();
		const style = doc.querySelector('style')?.textContent ?? '';
		for (const color of ['#1d4ed8', '#c81e1e']) expect(style).toContain(shownColor('pen', color, true));
		expect(style).not.toContain('#fef08a');
		// The theme is chosen by address, which only reaches what follows the targets.
		expect(doc.querySelector('#dark ~ g.ink path')).not.toBeNull();
	});

	it('survives a round trip and a change of mode', async () => {
		expect(await decodeInkSvg(await encodeInkSvg(scene))).toEqual({ ok: true, scene });
		expect(toInfinite(scene).transparent).toBe(true);
		expect(toPage({ ...newInfiniteScene(), transparent: true }).transparent).toBe(true);
	});

	it('is a newer schema, because older versions would give it paper', () => {
		const version = (json: string) => (JSON.parse(json) as { schemaVersion: number }).schemaVersion;
		expect(version(serializeScene(scene))).toBe(6);
		expect(version(serializeScene({ ...scene, transparent: undefined }))).toBe(4);
	});

	it('leaves other files as they were', async () => {
		const text = await encodeInkSvg({ ...scene, transparent: undefined });
		expect(text).not.toContain('<style>');
		expect(text).toContain('<rect');
	});
});
