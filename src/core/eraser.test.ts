import { expect, it } from 'vitest';
import { hitsStroke } from './eraser';
import type { Stroke } from './scene';

const line: Stroke = { tool: 'pen', color: '#000000', size: 2, samples: [{ x: 0, y: 0, pressure: 0.5 }, { x: 100, y: 0, pressure: 0.5 }] };
const at = (x: number, y: number) => ({ x, y });

it('hits between two distant samples', () => expect(hitsStroke(line, at(50, 5), at(50, 5), 8)).toBe(true));
it('misses beyond the radius', () => expect(hitsStroke(line, at(50, 12), at(50, 12), 8)).toBe(false));
it('hits a stroke crossed by a fast swipe', () => expect(hitsStroke(line, at(50, -200), at(50, 200), 8)).toBe(true));
it('hits a dot', () => {
	const dot = { ...line, samples: [{ x: 10, y: 10, pressure: 0.5 }] };
	expect(hitsStroke(dot, at(14, 10), at(14, 10), 8)).toBe(true);
	expect(hitsStroke(dot, at(40, 10), at(40, 10), 8)).toBe(false);
});
