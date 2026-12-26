import type { Point, Rect } from './geometry';
import { type Scene, type Stroke, addStroke, withStrokes } from './scene';
import type { TextTool } from './shape';

export type Measure = (text: string, size: number) => number;

/** On every Mac and iPad; Arial has the same widths elsewhere, so lines stay as they were broken. */
export const FONT = 'Helvetica, Arial, sans-serif';
export const LINE_HEIGHT = 1.25;
export const NOTE_SIDE = 200;
/** Between the edge of a note and its text, in font sizes. */
export const NOTE_PADDING = 0.6;
const NOTE_INK = '#000000';
/** From the top of a line to the feet of its letters, in font sizes. */
const BASELINE = 0.97;
/** Longest line on a canvas without edges, in font sizes. */
const MAX_LINE = 30;
/** Room for text that starts at the right edge of a page, in font sizes. */
const MIN_LINE = 6;
/** What rounding positions and sizes in the file can add to a line. */
const ROUNDING = 0.5;
// eslint-disable-next-line no-control-regex -- these are what XML does not allow
const INVALID = /[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g;

let context: CanvasRenderingContext2D | null = null;

const measureText: Measure = (text, size) => {
	if (text === '') return 0;
	const doc = window.document;
	context ??= doc.createElement('canvas').getContext('2d');
	if (!context) return (text.length * size) / 2;
	context.font = `100px ${FONT}`;
	return (context.measureText(text).width * size) / 100;
};

/**
 * Breaks text into lines. The lines keep their spaces and line breaks, so joined they are the text
 * again, and the file needs no other copy of it.
 */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
	const lines: string[] = [];
	const paragraphs = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
	for (const paragraph of paragraphs) {
		let line = '';
		const add = (part: string) => {
			if (line !== '' && measure((line + part).trimEnd()) > width) {
				lines.push(line);
				line = '';
			}
			line += part;
		};
		for (const word of paragraph.match(/\S+\s*|\s+/g) ?? []) {
			if (measure(word.trimEnd()) <= width) {
				add(word);
				continue;
			}
			if (line !== '') lines.push(line);
			line = '';
			for (const character of word) add(character);
		}
		lines.push(line);
	}
	if (text === '' || text.endsWith('\n')) lines.push('');
	return lines;
}

export function textOf(item: Stroke): string {
	return (item.lines ?? []).join('');
}

export function boxOf({ samples }: Stroke): Rect {
	const [a, b] = samples;
	return { x: a?.x ?? 0, y: a?.y ?? 0, width: (b?.x ?? 0) - (a?.x ?? 0), height: (b?.y ?? 0) - (a?.y ?? 0) };
}

export function paddingOf({ tool, size }: Stroke): number {
	return tool === 'note' ? size * NOTE_PADDING : 0;
}

/** The width at which the text of an item breaks. */
export function lineWidth(item: Stroke, scene: Scene): number {
	const { x, width } = boxOf(item);
	if (item.tool === 'note') return width - paddingOf(item) * 2;
	return Math.max(width, scene.mode === 'page' ? scene.width - x : item.size * MAX_LINE);
}

/** The item with this text, in a box that grows with it. */
export function fitText(item: Stroke, text: string, scene: Scene, measure: Measure = measureText): Stroke {
	const { x, y, width } = boxOf(item);
	const widthOf = (line: string) => measure(line, item.size);
	const clean = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(INVALID, '');
	const lines = wrap(clean, lineWidth(item, scene) + ROUNDING, widthOf);
	const height = lines.length * item.size * LINE_HEIGHT + paddingOf(item) * 2;
	const box = item.tool === 'note'
		? { width, height: Math.max(width, height) }
		: { width: Math.max(item.size / 2, ...lines.map((line) => widthOf(line.trimEnd()))), height };
	const up = (value: number) => Math.ceil(value * 10 - 0.001) / 10;
	const corner = { x: up(x + box.width), y: up(y + box.height), pressure: 0 };
	return { ...item, lines, samples: [{ x, y, pressure: 0 }, corner] };
}

/** An empty note around a point, or empty text that starts there. */
export function newText(scene: Scene, brush: { tool: TextTool; color: string; size: number }, at: Point): Stroke {
	const isNote = brush.tool === 'note';
	let x = isNote ? at.x - NOTE_SIDE / 2 : at.x;
	let y = at.y - (isNote ? NOTE_SIDE : brush.size * LINE_HEIGHT) / 2;
	if (scene.mode === 'page') {
		x = Math.max(0, Math.min(x, scene.width - (isNote ? NOTE_SIDE : brush.size * MIN_LINE)));
		y = Math.max(0, y);
	}
	const start = { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, pressure: 0 };
	const side = isNote ? NOTE_SIDE : 0;
	return fitText({ ...brush, samples: [start, { x: start.x + side, y: start.y + side, pressure: 0 }] }, '', scene);
}

/** The colour of a note is that of its paper. */
export function textColor({ tool, color }: Stroke): string {
	return tool === 'note' ? NOTE_INK : color;
}

/** Where each line is drawn: the left end of its baseline. */
export function textLines(item: Stroke): { text: string; x: number; y: number }[] {
	const { x, y } = boxOf(item);
	const padding = paddingOf(item);
	return (item.lines ?? []).map((line, i) => ({
		text: line.trimEnd(),
		x: x + padding,
		y: y + padding + item.size * (i * LINE_HEIGHT + BASELINE),
	})).filter(({ text }) => text !== '');
}

/** The scene after typing. Text without letters disappears; a note may stay empty to write on. */
export function putText(scene: Scene, original: Stroke | null, item: Stroke): Scene {
	const at = original ? scene.strokes.indexOf(original) : -1;
	if (item.tool === 'text' && textOf(item).trim() === '') {
		return at < 0 ? scene : { ...scene, strokes: scene.strokes.filter((stroke) => stroke !== original) };
	}
	return at < 0 ? addStroke(scene, item) : withStrokes(scene, scene.strokes.map((stroke) => (stroke === original ? item : stroke)), [item]);
}
