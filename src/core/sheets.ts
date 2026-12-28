import type { Rect, Size } from './geometry';
import { type Scene, boundsOf, sceneArea } from './scene';
import { isBox, trace } from './shape';
import { strokeBounds } from './stroke';

const A4 = { width: 595.28, height: 841.89 };
/** Points in a CSS pixel. */
const POINTS = 0.75;
/** Readers refuse a larger page. */
const MAX_POINTS = 14_400;
/** How far up from the end of a sheet to look for a gap, as part of the sheet. */
const SEARCH = 0.25;

export interface Sheets {
	/** Of every sheet, in points. */
	readonly size: Size;
	readonly scale: number;
	/** What each sheet shows of the drawing. */
	readonly areas: readonly Rect[];
}

/** A page longer than A4 goes on as many sheets as its ink needs; anything else is one sheet of its own size. */
export function sheetsOf(scene: Scene): Sheets {
	const area = sceneArea(scene);
	const { width, height } = area;
	const scale = A4.width / width;
	const length = Math.floor(A4.height / scale);
	if (scene.mode === 'infinite' || height <= length) {
		const own = Math.min(POINTS, MAX_POINTS / Math.max(width, height));
		return { size: { width: width * own, height: height * own }, scale: own, areas: [area] };
	}
	const bottom = scene.strokes.reduce((end, stroke) => Math.max(end, boundsOf(stroke).maxY), 0);
	// Highlighter often fills the gap between two lines, and a cut does it no harm.
	const spans = scene.strokes.filter(({ tool }) => tool !== 'highlighter')
		.map((stroke) => strokeBounds(trace(stroke), isBox(stroke.tool) ? 0 : stroke.size / 2));
	const areas: Rect[] = [];
	let y = 0;
	do {
		const limit = y + length;
		const end = Math.min(bottom, height) <= limit ? Math.min(height, limit) : cutBefore(limit, Math.floor(length * SEARCH), spans);
		areas.push({ x: 0, y, width, height: end - y });
		y = end;
	} while (y < Math.min(bottom, height));
	return { size: A4, scale, areas };
}

/** The place that cuts through the fewest strokes: the lowest gap, in its middle unless it reaches the limit. */
function cutBefore(limit: number, reach: number, spans: readonly { minY: number; maxY: number }[]): number {
	const crossed = new Array<number>(reach + 1).fill(0);
	for (const { minY, maxY } of spans) {
		const last = Math.min(reach, Math.ceil(limit - minY) - 1);
		for (let up = Math.max(0, Math.floor(limit - maxY) + 1); up <= last; up++) crossed[up] = (crossed[up] ?? 0) + 1;
	}
	const fewest = Math.min(...crossed);
	const start = crossed.indexOf(fewest);
	if (start === 0) return limit;
	const end = crossed.findIndex((count, up) => up > start && count !== fewest);
	return limit - Math.floor((start + (end < 0 ? crossed.length : end) - 1) / 2);
}
