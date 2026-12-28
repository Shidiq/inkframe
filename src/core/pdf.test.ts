// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { transform } from './ink-svg';
import { encodePdf, pdfPath, winAnsi } from './pdf';
import { type Scene, type Stroke, newScene } from './scene';

const at = (x: number, y: number) => ({ x, y, pressure: 0.5 });
const pen: Stroke = { tool: 'pen', color: '#ff0000', size: 3, samples: [at(20, 20), at(60, 40), at(100, 20)] };
const text: Stroke = { tool: 'text', color: '#000000', size: 20, samples: [at(20, 100), at(200, 125)], lines: ['a (b) é'] };

const latin1 = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

async function contentsOf(pdf: string): Promise<string[]> {
	const streams = [...pdf.matchAll(/obj\n<<\/Filter\/FlateDecode\/Length (\d+)>>stream\n/g)];
	return Promise.all(streams.map(async ({ 0: head, 1: length, index }) => {
		const start = index + head.length;
		const data = Uint8Array.from(pdf.slice(start, start + Number(length)), (char) => char.charCodeAt(0));
		return latin1(await transform(data, new DecompressionStream('deflate')));
	}));
}

it('turns path data into PDF operators', () => {
	expect(pdfPath('M0 32H100M10 0V50')).toBe('0 32 m\n100 32 l\n10 0 m\n10 50 l\n');
	expect(pdfPath('M1.5 2L-3 4Z')).toBe('1.5 2 m\n-3 4 l\nh\n');
	// The second control point mirrors the first one.
	expect(pdfPath('M0 0q30 30 60 0t60 0z')).toBe('0 0 m\n20 20 40 20 60 0 c\n80 -20 100 -20 120 0 c\nh\n');
	expect(pdfPath('M0 5a10 5 0 1 0 20 0a10 5 0 1 0-20 0Z')).toBe(
		'0 5 m\n0 7.76 4.48 10 10 10 c\n15.52 10 20 7.76 20 5 c\n20 2.24 15.52 0 10 0 c\n4.48 0 0 2.24 0 5 c\nh\n');
	expect(() => pdfPath('M0 0C1 1 2 2 3 3')).toThrow();
});

it('knows which text the built-in font can show', () => {
	expect(winAnsi('Aé€–')).toBe('41e98096');
	expect(winAnsi('')).toBe('');
	expect(winAnsi('halo 😀')).toBeNull();
	expect(winAnsi('ꦗꦮ')).toBeNull();
});

it('writes every object where the table says it is', async () => {
	const pdf = latin1(await encodePdf({ ...newScene(), strokes: [pen, text] }, document));
	const table = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
	expect(pdf.slice(table, table + 4)).toBe('xref');
	const offsets = [...pdf.slice(table).matchAll(/(\d{10}) 00000 n /g)].map((match) => Number(match[1]));
	expect(offsets.length).toBeGreaterThan(5);
	offsets.forEach((offset, i) => expect(pdf.slice(offset, offset + 8)).toContain(`${i + 1} 0 obj`));
	const [content] = await contentsOf(pdf);
	expect(content).toContain('<612028622920e9> Tj');
	expect(content).toContain('1 0 0 rg');
});

it('puts each stroke on the sheets that show it', async () => {
	const low = { ...pen, color: '#0000ff', samples: [at(20, 1500), at(90, 1520)] };
	const scene: Scene = { ...newScene(), height: 2000, strokes: [pen, low] };
	const pdf = latin1(await encodePdf(scene, document));
	expect(pdf).toContain('/Count 2/');
	const contents = await contentsOf(pdf);
	expect(contents.map((content) => [content.includes('1 0 0 rg'), content.includes('0 0 1 rg')])).toEqual([[true, false], [false, true]]);
});
