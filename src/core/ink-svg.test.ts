// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { decodeInkSvg, encodeInkSvg, prepareInkSvg } from './ink-svg';
import { type PageScene, type Stroke, newInfiniteScene, newScene } from './scene';
import { appendSample, type Sample } from './stroke';

function word(x: number, y: number, seed: number): Sample[] {
	const samples: Sample[] = [];
	for (let i = 0; i < 160; i++) {
		const phase = seed + i * 0.17;
		appendSample(samples, {
			x: x + i * 0.32 + Math.cos(phase) * 2.5,
			y: y - Math.sin(phase) * (seed % 3 === 0 ? 11 : 5),
			pressure: 0.4 + 0.2 * Math.sin(phase * 0.7),
		});
	}
	return samples;
}

function sceneWith(count: number): PageScene {
	const strokes: Stroke[] = [];
	for (let i = 0; i < count; i++) {
		strokes.push({
			tool: i % 10 === 0 ? 'highlighter' : 'pen',
			color: '#1d4ed8',
			size: 3,
			samples: word(40 + (i % 9) * 75, 26 + Math.floor(i / 9) * 32, i),
		});
	}
	return { ...newScene(), background: 'lines', height: 4000, strokes };
}

const metadata = (json: unknown) => `<svg xmlns="http://www.w3.org/2000/svg"><metadata id="inkframe">${btoa(JSON.stringify(json))}</metadata></svg>`;

describe('round trip', () => {
	it.each(['plain', 'lines', 'grid', 'dots'] as const)('returns an identical scene with background %s', async (background) => {
		const scene = { ...sceneWith(20), background };
		expect(await decodeInkSvg(await encodeInkSvg(scene))).toEqual({ ok: true, scene });
	});

	it('is stable: encoding a decoded file gives the same text', async () => {
		const text = await encodeInkSvg(sceneWith(20));
		const loaded = await decodeInkSvg(text);
		expect(loaded.ok && await encodeInkSvg(loaded.scene)).toBe(text);
	});
});

describe('file', () => {
	it('is well-formed SVG with the page as its viewBox', async () => {
		const doc = new DOMParser().parseFromString(await encodeInkSvg(sceneWith(3)), 'image/svg+xml');
		expect(doc.querySelector('parsererror')).toBeNull();
		expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 768 4000');
		expect(doc.querySelectorAll('g path')).toHaveLength(3);
	});

	it('shows only the frame of an infinite canvas, but keeps the ink around it', async () => {
		const ink = (x: number): Stroke => ({ tool: 'pen', color: '#000000', size: 3, samples: [{ x, y: 50, pressure: 0.5 }, { x: x + 20, y: 60, pressure: 0.6 }] });
		const scene = { ...newInfiniteScene(), background: 'grid' as const, frame: { x: -70, y: 10, width: 200, height: 100 }, strokes: [ink(0), ink(3000)] };
		const text = await encodeInkSvg(scene);
		const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
		expect(doc.documentElement.getAttribute('viewBox')).toBe('-70 10 200 100');
		expect(doc.documentElement.getAttribute('width')).toBe('200');
		expect(doc.querySelector('rect')?.getAttribute('x')).toBe('-70');
		expect(doc.querySelectorAll('g path')).toHaveLength(1);
		expect(await decodeInkSvg(text)).toEqual({ ok: true, scene });
		// Rules keep their place on the canvas wherever the frame is.
		const rules = [...(doc.querySelector('svg > path')?.getAttribute('d') ?? '').matchAll(/M(-?\d+) (-?\d+)([HV])/g)];
		expect(rules.length).toBeGreaterThan(5);
		for (const [, x, y, direction] of rules) expect(Number(direction === 'H' ? y : x) % 32).toBeCloseTo(0);
	});

	it('stays under 1.5 MB with 1,000 strokes', async () => {
		const bytes = new TextEncoder().encode(await encodeInkSvg(sceneWith(1000))).length;
		console.info(`1.000 stroke: ${(bytes / 1e6).toFixed(2)} MB`);
		expect(bytes).toBeLessThan(1_500_000);
	});
});

describe('unreadable files', () => {
	it.each([
		['broken XML', '<svg><metadata'],
		['an ordinary SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
		['an empty file', ''],
		['damaged data', '<svg xmlns="http://www.w3.org/2000/svg"><metadata id="inkframe">@@@</metadata></svg>'],
		['uncompressed data', metadata({ schemaVersion: 1 })],
	])('reports %s as corrupt', async (_name, text) => {
		expect(await decodeInkSvg(text)).toEqual({ ok: false, reason: 'corrupt' });
	});

	it('reports a truncated file as corrupt', async () => {
		const text = await encodeInkSvg(sceneWith(5));
		const damaged = text.replace(/(<metadata id="inkframe">.{200}).*?(<\/metadata>)/, '$1$2');
		expect(await decodeInkSvg(damaged)).toEqual({ ok: false, reason: 'corrupt' });
	});
});

it('writes the same file after preparing for the first save', async () => {
	const samples: Sample[] = [{ x: 10, y: 10, pressure: 0.4 }, { x: 30, y: 25, pressure: 0.6 }, { x: 60, y: 12, pressure: 0.5 }];
	const scene = (): PageScene => ({ ...newScene(), strokes: (['pen', 'highlighter', 'line'] as const).map((tool) => ({ tool, color: '#000000', size: 3, samples: tool === 'line' ? samples.slice(0, 2) : samples })) });
	const prepared = scene();
	await prepareInkSvg(prepared);
	expect(await encodeInkSvg(prepared)).toBe(await encodeInkSvg(scene()));
});
