import { describe, expect, it } from 'vitest';
import { dragFrame, gripAt } from './frame';

const frame = { x: 100, y: 100, width: 400, height: 300 };

describe('gripAt', () => {
	it.each([
		['the left edge', { x: 95, y: 250 }, { left: true, right: false, top: false, bottom: false }],
		['a corner', { x: 505, y: 392 }, { left: false, right: true, top: false, bottom: true }],
		['the inside', { x: 300, y: 250 }, { left: true, right: true, top: true, bottom: true }],
	])('finds %s', (_name, point, grip) => {
		expect(gripAt(frame, point, 20)).toEqual(grip);
	});

	it('finds nothing away from the frame', () => {
		expect(gripAt(frame, { x: 60, y: 250 }, 20)).toBeNull();
		expect(gripAt(frame, { x: 60, y: 60 }, 20)).toBeNull();
	});

	it('leaves room to move a frame that is small on screen', () => {
		const all = { left: true, right: true, top: true, bottom: true };
		expect(gripAt({ x: 0, y: 0, width: 30, height: 30 }, { x: 15, y: 15 }, 20)).toEqual(all);
	});
});

describe('dragFrame', () => {
	const drag = (x: number, y: number, dx: number, dy: number) => dragFrame(frame, gripAt(frame, { x, y }, 20)!, dx, dy);

	it('moves the whole frame', () => {
		expect(drag(300, 250, -150, 20)).toEqual({ ...frame, x: -50, y: 120 });
	});

	it('moves only the edges that are held', () => {
		expect(drag(100, 250, 30, 99)).toEqual({ x: 130, y: 100, width: 370, height: 300 });
		expect(drag(500, 400, 10, -50)).toEqual({ x: 100, y: 100, width: 410, height: 250 });
	});

	it('stops before the frame turns inside out', () => {
		const left = drag(100, 250, 9000, 0);
		expect(left.width).toBeGreaterThan(0);
		expect(left.x + left.width).toBe(500);
		const right = drag(500, 250, -9000, 0);
		expect(right.x).toBe(100);
		expect(right.width).toBe(left.width);
	});

	it('uses whole units', () => {
		expect(drag(300, 250, 0.4, 10.6)).toEqual({ ...frame, y: 111 });
	});
});
