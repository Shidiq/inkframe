import { getStrokeOutlinePoints, getStrokePoints } from 'perfect-freehand';
import { type Point, type Rect, simplify } from './geometry';

export type StrokeTool = 'pen' | 'highlighter';

export interface Sample extends Point {
	pressure: number;
}

export interface Bounds {
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
}

type ClientPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;

const MIN_SAMPLE_DISTANCE = 0.5;
/** The scale of the paths in the file. */
export const PATH_UNIT = 0.05;
const PATH_TOLERANCE = 0.12;
const SHARP_CORNER = 0.3;
const OUTLINE_SCALE = 10;

const round = (value: number, steps: number) => Math.round(value * steps) / steps;

/**
 * Adds a sample at the precision the file stores, so the drawing on screen is exactly the one
 * that is saved. A slow pen reports many samples per unit; those merge into one.
 */
export function appendSample(samples: Sample[], sample: Sample): void {
	const next = { x: round(sample.x, 10), y: round(sample.y, 10), pressure: round(sample.pressure, 100) };
	const last = samples[samples.length - 1];
	if (last && Math.hypot(next.x - last.x, next.y - last.y) < MIN_SAMPLE_DISTANCE) {
		last.pressure = Math.max(last.pressure, next.pressure);
	} else {
		samples.push(next);
	}
}

/**
 * The new part of `next`. On iPadOS each list of coalesced events starts with the last few of the
 * list before it, which would send the line back and forth.
 */
export function dropRepeats<T extends ClientPoint>(seen: readonly ClientPoint[], next: readonly T[]): T[] {
	const same = (a?: ClientPoint, b?: ClientPoint) =>
		!!a && !!b && Math.abs(a.clientX - b.clientX) < 0.1 && Math.abs(a.clientY - b.clientY) < 0.1;
	for (let count = Math.min(seen.length, next.length); count > 1; count--) {
		const repeat = next.slice(0, count);
		const moves = repeat.some((point) => !same(point, repeat[0]));
		if (moves && repeat.every((point, i) => same(point, seen[seen.length - count + i]))) return next.slice(count);
	}
	return [...next];
}

/** Some styluses report a constant pressure; those strokes get their width from speed instead. */
export function hasRealPressure(samples: readonly Sample[]): boolean {
	return samples.some((sample) => sample.pressure !== samples[0]?.pressure);
}

/** The digitizer reports positions in half pixels; those steps show in small writing. */
function smooth(samples: readonly Sample[]): readonly Sample[] {
	return samples.map((sample, i) => {
		const before = samples[i - 1];
		const after = samples[i + 1];
		if (!before || !after) return sample;
		const mean = (key: keyof Sample) => (before[key] + 2 * sample[key] + after[key]) / 4;
		return { x: mean('x'), y: mean('y'), pressure: mean('pressure') };
	});
}

function outline(tool: StrokeTool, samples: readonly Sample[], size: number): Point[] {
	// getStroke() skips points within `size` of the start and within 3 units of the end, which is
	// half of a small letter. Calling its two steps apart avoids the first, scaling up the second.
	const scaled = smooth(smooth(samples)).map(({ x, y, pressure }) => [x * OUTLINE_SCALE, y * OUTLINE_SCALE, pressure]);
	// Below the library default of 0.5, which makes the ink trail visibly behind the pen.
	const points = getStrokePoints(scaled, { size: 0, streamline: 0.3, last: true });
	return getStrokeOutlinePoints(points, {
		size: size * OUTLINE_SCALE,
		thinning: tool === 'pen' ? 0.5 : 0,
		// The default of 0.5 drops outline detail smaller than half the pen, such as the hole in an "e".
		smoothing: 0.1,
		simulatePressure: !hasRealPressure(samples),
		last: true,
	}).map(([x, y]) => ({ x: x / OUTLINE_SCALE, y: y / OUTLINE_SCALE }));
}

/** Smooth path data for the screen, where the page can be zoomed. */
export function strokePath(tool: StrokeTool, samples: readonly Sample[], size: number): string {
	const points = outline(tool, samples, size);
	const first = points[0];
	if (!first) return '';
	const format = (x: number, y: number) => `${x.toFixed(2)} ${y.toFixed(2)}`;
	let path = `M${format(first.x, first.y)}`;
	points.forEach(({ x, y }, i) => {
		const next = points[(i + 1) % points.length] ?? first;
		path += `Q${format(x, y)} ${format((x + next.x) / 2, (y + next.y) / 2)}`;
	});
	return `${path}Z`;
}

/**
 * Path data for the file, in whole PATH_UNITs: a curve through the middle of every side of the
 * simplified outline. The `t` command derives each control point from the one before, so a curve
 * costs no more than a line.
 */
export function compactPath(tool: StrokeTool, samples: readonly Sample[], size: number): string {
	const [first, ...others] = curveCorners(simplify(outline(tool, samples, size), PATH_TOLERANCE));
	const last = others[others.length - 1];
	if (!first || !last) return '';
	// Corners are whole tenths, so their middle is a whole unit and rounding errors cannot add up.
	const middle = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y });
	let at = middle(last, first);
	let path = `M${at.x} ${at.y}q${first.x * 2 - at.x} ${first.y * 2 - at.y}`;
	let corner = first;
	[...others, first].forEach((next, i) => {
		const end = middle(corner, next);
		if (i === 1) path += 't';
		for (const value of [end.x - at.x, end.y - at.y]) path += /\d$/.test(path) && value >= 0 ? ` ${value}` : value;
		at = end;
		corner = next;
	});
	return `${path}z`;
}

/** Control points in tenths for a curve through `points`; a corner that must stay sharp comes twice. */
function curveCorners(points: Point[]): Point[] {
	const tenths = (x: number, y: number) => ({ x: Math.round(x * 10), y: Math.round(y * 10) });
	return points.flatMap((point, i) => {
		const before = points[(i || points.length) - 1] ?? point;
		const after = points[(i + 1) % points.length] ?? point;
		const [dx, dy] = [after.x - before.x, after.y - before.y];
		const length = Math.hypot(dx, dy);
		const height = length > 0 ? ((point.x - before.x) * dy - (point.y - before.y) * dx) / length : Infinity;
		const shift = height / 4;
		if (Math.abs(shift) > SHARP_CORNER) return [tenths(point.x, point.y), tenths(point.x, point.y)];
		// The curve cuts every corner a little, which without this would make the ink thinner.
		return [tenths(point.x + (shift * dy) / length, point.y - (shift * dx) / length)];
	});
}

/** The stroke as a plain line, for a zoom at which the shape of its edges cannot be seen. */
export function centreLine(tool: StrokeTool, samples: readonly Sample[], size: number): { path: string; width: number } {
	const points = simplify([...samples], 0.5);
	const path = [...points, ...points.slice(-1)].map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join('');
	// What perfect-freehand makes of the average pressure.
	const pressure = samples.reduce((sum, sample) => sum + sample.pressure, 0) / samples.length;
	return { path, width: tool === 'pen' ? size * (0.5 + pressure) : size };
}

export function strokeBounds(samples: readonly Point[], size: number): Bounds {
	const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const { x, y } of samples) {
		bounds.minX = Math.min(bounds.minX, x - size);
		bounds.minY = Math.min(bounds.minY, y - size);
		bounds.maxX = Math.max(bounds.maxX, x + size);
		bounds.maxY = Math.max(bounds.maxY, y + size);
	}
	return bounds;
}

export function joinBounds(all: readonly Bounds[]): Bounds {
	const joined = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
	for (const { minX, minY, maxX, maxY } of all) {
		joined.minX = Math.min(joined.minX, minX);
		joined.minY = Math.min(joined.minY, minY);
		joined.maxX = Math.max(joined.maxX, maxX);
		joined.maxY = Math.max(joined.maxY, maxY);
	}
	return joined;
}

export function toBounds({ x, y, width, height }: Rect): Bounds {
	return { minX: x, minY: y, maxX: x + width, maxY: y + height };
}

export function intersects(a: Bounds, b: Bounds): boolean {
	return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}
