import type { Camera } from './camera';
import { hitsStroke } from './eraser';
import type { Grip } from './frame';
import type { Point, Rect } from './geometry';
import { type Scene, type Stroke, boundsOf, lineBounds, withStrokes } from './scene';
import { LAYERS, kindOf, lassoPoints } from './shape';
import { intersects, joinBounds, strokeBounds } from './stroke';

const MIN_FACTOR = 0.1;

/** How a selection is dragged: new = old * scale + (x, y). */
export type Transform = Camera;

/** Strokes that lie at least half inside the loop. */
export function strokesInside(strokes: readonly Stroke[], loop: readonly Point[]): Stroke[] {
	const area = strokeBounds(loop, 0);
	return strokes.filter((stroke) => {
		if (!intersects(boundsOf(stroke), area)) return false;
		const points = lassoPoints(stroke);
		return points.filter((point) => isInside(point, loop)).length * 2 >= points.length;
	});
}

/** By winding number, so a loop that crosses or repeats itself has no holes. */
function isInside(point: Point, loop: readonly Point[]): boolean {
	let winding = 0;
	loop.forEach((a, i) => {
		const b = loop[(i + 1) % loop.length] ?? a;
		if (a.y > point.y === b.y > point.y) return;
		if (point.x < a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y)) winding += b.y > a.y ? 1 : -1;
	});
	return winding !== 0;
}

/** The topmost stroke under a tap. */
export function strokeAt(strokes: readonly Stroke[], point: Point, radius: number): Stroke | null {
	const layer = ({ tool }: Stroke) => LAYERS.findIndex((kinds) => kinds.includes(kindOf(tool)));
	const area = strokeBounds([point], radius);
	const hits = strokes.filter((stroke) => intersects(boundsOf(stroke), area) && hitsStroke(stroke, point, point, radius));
	return hits.reduce<Stroke | null>((top, stroke) => (top && layer(top) > layer(stroke) ? top : stroke), null);
}

export function selectionArea(strokes: readonly Stroke[]): Rect | null {
	if (strokes.length === 0) return null;
	const { minX, minY, maxX, maxY } = joinBounds(strokes.map(boundsOf));
	return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function moveWithin(scene: Scene, strokes: readonly Stroke[], dx: number, dy: number): Transform {
	let [x, y] = [dx, dy];
	if (scene.mode === 'page') {
		const ink = lineBounds(strokes);
		x = Math.max(-ink.minX, Math.min(scene.width - ink.maxX, dx));
		y = Math.max(-ink.minY, dy);
	}
	return { x: tenth(x), y: tenth(y), scale: 1 };
}

/** Scales by a dragged corner of `area`; the opposite corner stays where it is. */
export function scaleWithin(scene: Scene, strokes: readonly Stroke[], area: Rect, grip: Grip, dx: number, dy: number): Transform {
	const fixed = { x: grip.left ? area.x + area.width : area.x, y: grip.top ? area.y + area.height : area.y };
	const [width, height] = [grip.left ? -area.width : area.width, grip.top ? -area.height : area.height];
	let factor = 1 + (dx * width + dy * height) / (width * width + height * height);
	if (scene.mode === 'page') {
		const ink = lineBounds(strokes);
		// The thickness of ink at an edge reaches beyond the page.
		fixed.x = Math.min(scene.width, Math.max(0, fixed.x));
		fixed.y = Math.max(0, fixed.y);
		if (ink.maxX > fixed.x) factor = Math.min(factor, (scene.width - fixed.x) / (ink.maxX - fixed.x));
		if (ink.minX < fixed.x) factor = Math.min(factor, fixed.x / (fixed.x - ink.minX));
		if (ink.minY < fixed.y) factor = Math.min(factor, fixed.y / (fixed.y - ink.minY));
	}
	const scale = Math.max(MIN_FACTOR, factor);
	return { x: fixed.x * (1 - scale), y: fixed.y * (1 - scale), scale };
}

/** At the precision the file stores. */
export function transformStroke(stroke: Stroke, { x, y, scale }: Transform): Stroke {
	return {
		...stroke,
		size: Math.max(0.1, Math.round(stroke.size * scale * 100) / 100),
		samples: stroke.samples.map((sample) => ({ x: tenth(sample.x * scale + x), y: tenth(sample.y * scale + y), pressure: sample.pressure })),
	};
}

export function replaceStrokes(scene: Scene, changed: ReadonlyMap<Stroke, Stroke>): Scene {
	return withStrokes(scene, scene.strokes.map((stroke) => changed.get(stroke) ?? stroke), [...changed.values()]);
}

function tenth(value: number): number {
	return Math.round(value * 10) / 10;
}
