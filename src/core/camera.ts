import type { Point, Rect, Size } from './geometry';

/** Maps world to screen: screen = world * scale + (x, y). */
export interface Camera extends Point {
	scale: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
const MAX_FIT_SCALE = 2;
const FIT_PADDING = 24;

export function toWorld(camera: Camera, screen: Point): Point {
	return {
		x: (screen.x - camera.x) / camera.scale,
		y: (screen.y - camera.y) / camera.scale,
	};
}

export function pan(camera: Camera, dx: number, dy: number): Camera {
	return { x: camera.x + dx, y: camera.y + dy, scale: camera.scale };
}

export function zoomAt(camera: Camera, factor: number, screen: Point, minScale = MIN_SCALE): Camera {
	const scale = Math.min(MAX_SCALE, Math.max(minScale, camera.scale * factor));
	const world = toWorld(camera, screen);
	return { x: screen.x - world.x * scale, y: screen.y - world.y * scale, scale };
}

export function pinch(camera: Camera, from: [Point, Point], to: [Point, Point], minScale = MIN_SCALE): Camera {
	const distance = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
	const middle = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
	const start = middle(from);
	const end = middle(to);
	const zoomed = zoomAt(camera, distance(to) / distance(from), start, minScale);
	return pan(zoomed, end.x - start.x, end.y - start.y);
}

/** Centres an area in the view, as large as fits. */
export function fitArea(area: Rect, view: Size): Camera {
	const scale = Math.min(MAX_FIT_SCALE, Math.max(MIN_SCALE, Math.min(
		(view.width - FIT_PADDING * 2) / area.width,
		(view.height - FIT_PADDING * 2) / area.height,
	)));
	return {
		x: view.width / 2 - (area.x + area.width / 2) * scale,
		y: view.height / 2 - (area.y + area.height / 2) * scale,
		scale,
	};
}
