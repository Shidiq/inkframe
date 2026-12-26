import { describe, expect, it } from 'vitest';
import { MAX_SCALE, MIN_SCALE, fitArea, pan, pinch, toWorld, zoomAt } from './camera';

const start = { x: 40, y: -20, scale: 1.5 };

describe('camera', () => {
	it('maps the screen offset to the world origin', () => {
		expect(toWorld(start, { x: 40, y: -20 })).toEqual({ x: 0, y: 0 });
	});

	it('pans in screen pixels regardless of scale', () => {
		expect(pan(start, 10, 5)).toEqual({ x: 50, y: -15, scale: 1.5 });
	});

	it('keeps the world point under the cursor fixed while zooming', () => {
		const at = { x: 200, y: 300 };
		const before = toWorld(start, at);
		const after = toWorld(zoomAt(start, 2, at), at);
		expect(after.x).toBeCloseTo(before.x);
		expect(after.y).toBeCloseTo(before.y);
	});

	it('clamps the scale without drifting', () => {
		const at = { x: 200, y: 300 };
		const max = zoomAt(start, 1000, at);
		expect(max.scale).toBe(MAX_SCALE);
		expect(zoomAt(max, 2, at)).toEqual(max);
		expect(zoomAt(start, 0.0001, at).scale).toBe(MIN_SCALE);
	});

	it('stops at the given minimum without drifting', () => {
		const at = { x: 200, y: 300 };
		const low = zoomAt(start, 0.01, at, 1.5);
		expect(low).toEqual(start);
	});

	it('keeps both fingers on their world points during a pinch', () => {
		const a = { x: 100, y: 100 };
		const b = { x: 200, y: 100 };
		const a2 = { x: 80, y: 130 };
		const b2 = { x: 280, y: 130 };
		const next = pinch(start, [a, b], [a2, b2]);
		expect(next.scale).toBeCloseTo(3);
		expect(toWorld(next, a2).x).toBeCloseTo(toWorld(start, a).x);
		expect(toWorld(next, b2).y).toBeCloseTo(toWorld(start, b).y);
	});

	it('fits an area into the middle of the view', () => {
		const view = { width: 1000, height: 600 };
		const area = { x: -500, y: 200, width: 2000, height: 400 };
		const camera = fitArea(area, view);
		expect(camera.scale).toBeGreaterThan(0.4);
		expect(camera.scale).toBeLessThanOrEqual(0.5);
		const centre = toWorld(camera, { x: 500, y: 300 });
		expect(centre.x).toBeCloseTo(500);
		expect(centre.y).toBeCloseTo(400);
	});

	it('does not blow up a tiny area or leave the zoom range for a huge one', () => {
		const view = { width: 1000, height: 600 };
		expect(fitArea({ x: 0, y: 0, width: 5, height: 5 }, view).scale).toBeLessThanOrEqual(2);
		expect(fitArea({ x: 0, y: 0, width: 1e6, height: 5 }, view).scale).toBe(MIN_SCALE);
	});

	it('survives two fingers reported at the same point', () => {
		const p = { x: 100, y: 100 };
		const next = pinch(start, [p, p], [p, { x: 150, y: 100 }]);
		expect(Number.isFinite(next.scale)).toBe(true);
	});
});
