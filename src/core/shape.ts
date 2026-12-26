import type { Point } from './geometry';
import type { Stroke } from './scene';
import type { Sample, StrokeTool } from './stroke';

export const SHAPE_TOOLS = ['rectangle', 'ellipse', 'line', 'arrow'] as const;
export type ShapeTool = (typeof SHAPE_TOOLS)[number];
export const TEXT_TOOLS = ['text', 'note'] as const;
export type TextTool = (typeof TEXT_TOOLS)[number];

/** Tools with colours and sizes of their own; shapes use those of the pen. */
export type Kind = StrokeTool | TextTool;

export type Layer = Kind | 'image';

/** From the bottom up. Highlighter and ink stay visible on images and notes. */
export const LAYERS: readonly (readonly Layer[])[] = [['image', 'note'], ['highlighter'], ['pen', 'text']];

/** Length of an arrow head, in thicknesses of its line. */
const ARROW_HEAD = 5;
const ARROW_ANGLE = Math.PI / 6;
const ELLIPSE_SIDES = 48;
const LASSO_POINTS = 100;

export function isShape(tool: Stroke['tool']): tool is ShapeTool {
	return SHAPE_TOOLS.some((name) => name === tool);
}

export function isText(tool: Stroke['tool']): tool is TextTool {
	return TEXT_TOOLS.some((name) => name === tool);
}

/** What fills a box. A tap finds it anywhere inside, and the eraser leaves it alone. */
export function isBox(tool: Stroke['tool']): tool is TextTool | 'image' {
	return isText(tool) || tool === 'image';
}

export function kindOf(tool: Stroke['tool']): Layer {
	return isShape(tool) ? 'pen' : tool;
}

/** The shape between the ends of a pen's path, or null when the pen hardly moved. */
export function drawnShape(brush: Omit<Stroke, 'samples'>, path: readonly Sample[], minLength: number): Stroke | null {
	const from = path[0];
	const to = path[path.length - 1];
	if (!from || !to || Math.hypot(to.x - from.x, to.y - from.y) < minLength) return null;
	return { ...brush, samples: [{ ...from, pressure: 0 }, { ...to, pressure: 0 }] };
}

/** The line that ink or a shape follows. A shape is stored as two points, its corners or its ends; text and images as the corners of their box. */
export function trace({ tool, samples, size }: Stroke): readonly Point[] {
	const [a, b] = samples;
	if (!a || !b || tool === 'pen' || tool === 'highlighter') return samples;
	if (tool === 'line') return [a, b];
	if (tool === 'rectangle' || isBox(tool)) return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }, a];
	if (tool === 'ellipse') {
		return Array.from({ length: ELLIPSE_SIDES + 1 }, (_, i) => {
			const angle = (i / ELLIPSE_SIDES) * 2 * Math.PI;
			return { x: (a.x + b.x + (b.x - a.x) * Math.cos(angle)) / 2, y: (a.y + b.y + (b.y - a.y) * Math.sin(angle)) / 2 };
		});
	}
	const direction = Math.atan2(b.y - a.y, b.x - a.x);
	const length = Math.min(size * ARROW_HEAD, Math.hypot(b.x - a.x, b.y - a.y));
	const barb = (angle: number) => ({ x: b.x - length * Math.cos(direction + angle), y: b.y - length * Math.sin(direction + angle) });
	return [a, b, barb(ARROW_ANGLE), b, barb(-ARROW_ANGLE)];
}

/** Path data to be stroked, in multiples of `unit`. */
export function shapePath(shape: Stroke, unit = 1): string {
	const format = (value: number) => Math.round((value / unit) * 100) / 100;
	const [a, b] = shape.samples;
	if (shape.tool === 'ellipse' && a && b) {
		const [width, height] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
		const arc = (across: number) => `a${format(width / 2)} ${format(height / 2)} 0 1 0 ${format(across)} 0`;
		return `M${format(Math.min(a.x, b.x))} ${format((a.y + b.y) / 2)}${arc(width)}${arc(-width)}Z`;
	}
	const lines = trace(shape).map(({ x, y }) => `${format(x)} ${format(y)}`).join('L');
	return `M${lines}${shape.tool === 'rectangle' ? 'Z' : ''}`;
}

/** Points to test against a lasso. Those of anything but ink are spread evenly, so each counts for the same length. */
export function lassoPoints(stroke: Stroke): readonly Point[] {
	if (!isShape(stroke.tool) && !isBox(stroke.tool)) return stroke.samples;
	const points = trace(stroke);
	const sides = points.slice(1).map((b, i) => {
		const a = points[i] ?? b;
		return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
	});
	const total = sides.reduce((sum, { length }) => sum + length, 0);
	return sides.flatMap(({ a, b, length }) => {
		const count = Math.ceil((length / total) * LASSO_POINTS);
		return Array.from({ length: count }, (_, i) => {
			const t = (i + 0.5) / count;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		});
	});
}
