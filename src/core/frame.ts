import type { Point, Rect } from './geometry';

const MIN_FRAME = 64;

/** The edges that follow the pen: one or two to resize, all four to move. */
export interface Grip {
	left: boolean;
	right: boolean;
	top: boolean;
	bottom: boolean;
}

export function gripAt(frame: Rect, point: Point, reach: number): Grip | null {
	const right = frame.x + frame.width;
	const bottom = frame.y + frame.height;
	if (point.x < frame.x - reach || point.x > right + reach || point.y < frame.y - reach || point.y > bottom + reach) return null;
	// Inward the reach shrinks with the frame, so a small one can still be moved by its middle.
	const isNear = (value: number, edge: number, inward: number, length: number) =>
		(value - edge) * inward < Math.min(reach, length / 4);
	const grip = {
		left: isNear(point.x, frame.x, 1, frame.width),
		right: isNear(point.x, right, -1, frame.width),
		top: isNear(point.y, frame.y, 1, frame.height),
		bottom: isNear(point.y, bottom, -1, frame.height),
	};
	return Object.values(grip).some(Boolean) ? grip : { left: true, right: true, top: true, bottom: true };
}

export function dragFrame(frame: Rect, grip: Grip, dx: number, dy: number): Rect {
	const [x, width] = dragSide(frame.x, frame.width, grip.left, grip.right, Math.round(dx));
	const [y, height] = dragSide(frame.y, frame.height, grip.top, grip.bottom, Math.round(dy));
	return { x, y, width, height };
}

function dragSide(start: number, length: number, movesStart: boolean, movesEnd: boolean, by: number): [number, number] {
	if (movesStart && movesEnd) return [start + by, length];
	const min = Math.min(MIN_FRAME, length);
	if (movesStart) {
		const next = Math.max(min, length - by);
		return [start + length - next, next];
	}
	return [start, movesEnd ? Math.max(min, length + by) : length];
}
