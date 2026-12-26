// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BrushChoice } from '../brushes';
import { decodeInkSvg, encodeInkSvg } from './ink-svg';
import { type PageScene, type Scene, type Stroke, boundsOf, newInfiniteScene, newScene, parseScene, serializeScene, toPage } from './scene';
import { strokeAt, strokesInside, transformStroke } from './selection';
import { NOTE_SIDE, fitText, newText, textLines, wrap } from './text';

/** Every character is half as wide as the text is high. */
const measure = (text: string, size: number) => text.length * size / 2;
const at = { x: 100, y: 100 };
const make = (tool: 'text' | 'note', text: string, scene: Scene = newScene()): Stroke =>
	fitText(newText(scene, { tool, color: '#000000', size: 20 }, at), text, scene, measure);
const pen: Stroke = { tool: 'pen', color: '#000000', size: 3, samples: [{ x: 110, y: 110, pressure: 0.5 }, { x: 140, y: 120, pressure: 0.6 }] };
const loop = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const size = (stroke: Stroke) => {
	const { minX, minY, maxX, maxY } = boundsOf(stroke);
	return { width: maxX - minX, height: maxY - minY };
};

describe('wrap', () => {
	const lines = (text: string, width: number) => wrap(text, width, (part) => part.length);

	it('breaks between words and keeps every character', () => {
		expect(lines('satu dua tiga', 8)).toEqual(['satu dua ', 'tiga']);
		expect(lines('satu dua  tiga', 4)).toEqual(['satu ', 'dua  ', 'tiga']);
	});

	it('keeps typed line breaks, empty lines and indents', () => {
		expect(lines('a\n\n  b\n', 10)).toEqual(['a\n', '\n', '  b\n', '']);
		expect(lines('', 10)).toEqual(['']);
	});

	it('breaks a word that is too long for a line, but never an emoji', () => {
		expect(lines('ya abcdefgh', 4)).toEqual(['ya ', 'abcd', 'efgh']);
		expect(lines('😀😀😀', 4)).toEqual(['😀😀', '😀']);
	});

	it.each(['satu dua tiga empat', ' \n x\n\n', 'panjangsekalitanpaspasi ya', 'a  b   c '])('gives %j back when joined', (text) => {
		for (const width of [1, 3, 7, 50]) expect(lines(text, width).join('')).toBe(text);
	});
});

describe('size', () => {
	it('fits text closely', () => {
		expect(size(make('text', 'halo\nkamu semua'))).toEqual({ width: 100, height: 50 });
	});

	it('wraps text at the edge of the page', () => {
		const text = make('text', 'kata '.repeat(40));
		expect(boundsOf(text).maxX).toBeLessThanOrEqual(768);
		expect(text.lines?.length).toBeGreaterThan(1);
	});

	it('keeps a note square until its text needs more', () => {
		expect(size(make('note', 'pendek'))).toEqual({ width: NOTE_SIDE, height: NOTE_SIDE });
		const long = size(make('note', 'kata '.repeat(60)));
		expect(long.width).toBe(NOTE_SIDE);
		expect(long.height).toBeGreaterThan(NOTE_SIDE);
	});

	it('puts new text at least partly, and a new note wholly, on the page', () => {
		for (const point of [{ x: 0, y: 0 }, { x: 768, y: 0 }]) {
			const note = boundsOf(newText(newScene(), { tool: 'note', color: '#000000', size: 20 }, point));
			expect([note.minX >= 0, note.maxX <= 768, note.minY >= 0]).toEqual([true, true, true]);
			const text = boundsOf(newText(newScene(), { tool: 'text', color: '#000000', size: 20 }, point));
			expect([text.minX >= 0, text.minX <= 700, text.minY >= 0]).toEqual([true, true, true]);
		}
	});

	it('drops characters that a file cannot hold', () => {
		expect(make('text', 'a\u0000b\u000bc\td').lines).toEqual(['abc    d']);
	});
});

describe('file', () => {
	const hard = '<b>&"halo" \n  é 😀 日本\n';

	it.each([newScene(), newInfiniteScene()])('returns identical text and notes from a drawing in mode $mode', async (empty) => {
		const scene = { ...empty, strokes: [make('note', hard, empty), pen, make('text', hard, empty), make('note', '', empty)] };
		expect(await decodeInkSvg(await encodeInkSvg(scene))).toEqual({ ok: true, scene });
	});

	it('shows each line as readable text', async () => {
		const scene = { ...newScene(), strokes: [make('text', hard)] };
		const doc = new DOMParser().parseFromString(await encodeInkSvg(scene), 'image/svg+xml');
		expect(doc.querySelector('parsererror')).toBeNull();
		expect([...doc.querySelectorAll('text tspan')].map((line) => line.textContent)).toEqual(['<b>&"halo"', '  é 😀 日本']);
	});

	it('puts notes under highlighter, and both under ink', async () => {
		const marker: Stroke = { ...pen, tool: 'highlighter', color: '#facc15' };
		const note = { ...make('note', 'x'), color: '#fef08a' };
		const text = await encodeInkSvg({ ...newScene(), strokes: [pen, marker, note] });
		const order = ['#fef08a', '#facc15', 'fill="#000000" d='].map((color) => text.indexOf(color));
		expect(order).toEqual([...order].sort((a, b) => a - b));
		expect(order[0]).toBeGreaterThan(0);
	});

	it('is a newer schema only when it holds text', () => {
		const version = (...strokes: Stroke[]) => (JSON.parse(serializeScene({ ...newScene(), strokes })) as { schemaVersion: number }).schemaVersion;
		expect([version(pen), version({ ...pen, tool: 'line' }), version(make('note', ''))]).toEqual([1, 3, 4]);
	});

	it.each([undefined, 'teks', [1], []])('refuses text whose lines are %j', (lines) => {
		const data = JSON.parse(serializeScene({ ...newScene(), strokes: [make('text', 'x')] })) as { strokes: { l: unknown }[] };
		if (data.strokes[0]) data.strokes[0].l = lines;
		expect(parseScene(data)).toEqual({ ok: false, reason: 'corrupt' });
	});
});

describe('selecting', () => {
	it('finds text and notes by a tap anywhere on them, ink on a note first', () => {
		const note = make('note', 'x');
		expect(strokeAt([pen, note], { x: 125, y: 180 }, 5)).toBe(note);
		expect(strokeAt([pen, note], { x: 125, y: 115 }, 5)).toBe(pen);
		expect(strokeAt([note], { x: 500, y: 500 }, 5)).toBeNull();
	});

	it('takes only the ink when the loop is drawn on a note', () => {
		const note = make('note', 'x');
		expect(strokesInside([note, pen], loop(105, 105, 150, 130))).toEqual([pen]);
		expect(strokesInside([note, pen], loop(-50, -50, 400, 400))).toEqual([note, pen]);
	});

	it('scales text with its lines unchanged', () => {
		const text = make('text', 'kata '.repeat(40));
		const half = transformStroke(text, { x: 0, y: 0, scale: 0.5 });
		expect(half.lines).toBe(text.lines);
		expect(half.size).toBe(10);
		// Positions are stored in tenths.
		expect(Math.abs((textLines(half)[1]?.y ?? 0) - (textLines(text)[1]?.y ?? 0) / 2)).toBeLessThanOrEqual(0.1);
	});

	it('fits text that is too wide on a page', () => {
		const wide = transformStroke(make('text', 'kata '.repeat(12), newInfiniteScene()), { x: 0, y: 0, scale: 3 });
		const page: PageScene = toPage({ ...newInfiniteScene(), strokes: [wide] });
		expect(boundsOf(page.strokes[0] ?? wide).maxX).toBeLessThanOrEqual(768);
	});
});

it('remembers colour and size for text and notes apart from the pen', () => {
	const brushes = new BrushChoice();
	brushes.select('note');
	const { color } = brushes;
	brushes.change({ size: 40 });
	expect(brushes.brush).toEqual({ tool: 'note', color, size: 40 });
	brushes.select('text');
	expect(brushes.color).toBe('#000000');
	brushes.select('pen');
	expect(brushes.brush).toEqual({ tool: 'pen', color: '#000000', size: 3 });
});
