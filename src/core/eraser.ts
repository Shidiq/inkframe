import { type Point, segmentDistance } from './geometry';
import { type Stroke, boundsOf } from './scene';
import { isBox, trace } from './shape';

/** Whether the pen, moving from `from` to `to`, touches the stroke. */
export function hitsStroke(stroke: Stroke, from: Point, to: Point, radius: number): boolean {
	const { minX, minY, maxX, maxY } = boundsOf(stroke);
	if (isBox(stroke.tool) && to.x >= minX && to.x <= maxX && to.y >= minY && to.y <= maxY) return true;
	const reach = radius + (isBox(stroke.tool) ? 0 : stroke.size / 2);
	return trace(stroke).some((point, i, points) => segmentDistance(points[i - 1] ?? point, point, from, to) <= reach);
}
