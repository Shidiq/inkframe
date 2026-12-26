import { describe, expect, it } from 'vitest';
import { type Point, distanceToSegment } from './geometry';
import { PATH_UNIT, appendSample, centreLine, compactPath, dropRepeats, hasRealPressure, intersects, strokeBounds, strokePath, type Sample } from './stroke';

const line = (pressures: number[]): Sample[] => pressures.map((pressure, i) => ({ x: i * 10, y: 0, pressure }));

describe('hasRealPressure', () => {
	it('is false when the device reports a constant value', () => {
		expect(hasRealPressure(line([0.5, 0.5, 0.5]))).toBe(false);
		expect(hasRealPressure(line([0, 0, 0]))).toBe(false);
	});

	it('is true when the pressure varies', () => {
		expect(hasRealPressure(line([0.2, 0.5, 0.4]))).toBe(true);
	});
});

describe('strokePath', () => {
	it('returns a closed path without invalid numbers', () => {
		const d = strokePath('pen', line([0.2, 0.5, 0.4, 0.3]), 3);
		expect(d).toMatch(/^M.*Z$/);
		expect(d).not.toMatch(/NaN|Infinity|undefined/);
	});

	it('draws a dot for a single tap', () => {
		expect(strokePath('pen', line([0.5]), 3)).toMatch(/^M.*Z$/);
	});

	it('is empty for no samples', () => {
		expect(strokePath('pen', [], 3)).toBe('');
	});

	it('gets thicker with more pressure', () => {
		const thickness = (pressure: number) => {
			const ys = [...strokePath('pen', line([pressure, pressure + 0.01, pressure, pressure]), 10)
				.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
			return Math.max(...ys) - Math.min(...ys);
		};
		expect(thickness(0.9)).toBeGreaterThan(thickness(0.1));
	});
});

describe('small handwriting', () => {
	const corners = (samples: Sample[], size: number) => [...strokePath('pen', samples, size).matchAll(/Q(-?[\d.]+) (-?[\d.]+)/g)]
		.map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

	it('keeps the start and end of a letter no bigger than the pen is wide', () => {
		const at = (i: number, radius: number) => {
			const angle = Math.PI * (i / 11);
			return { x: 100 + radius * Math.cos(angle), y: 100 + radius * Math.sin(angle) };
		};
		const bowl = Array.from({ length: 12 }, (_, i) => ({ ...at(i, 2.5), pressure: 0.1 + i / 100 }));
		const edge = corners(bowl, 2);
		const inked = (p: { x: number; y: number }) => {
			const winding = edge.reduce((sum, a, i) => {
				const b = edge[(i + 1) % edge.length] ?? a;
				if (a.y > p.y === b.y > p.y || p.x > a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y)) return sum;
				return sum + (b.y > a.y ? 1 : -1);
			}, 0);
			return winding !== 0;
		};
		// The pen is about 1.2 wide at this pressure, so ink reaches about 0.6 to either side.
		bowl.forEach((_, i) => {
			expect([1.6, 2.1, 2.9, 3.4].map((radius) => inked(at(i, radius)))).toEqual([false, true, true, false]);
		});
	});

	it('evens out the half-pixel steps of the digitizer', () => {
		const steps = Array.from({ length: 40 }, (_, i) => ({ x: i * 0.8, y: i % 2 ? 0.3 : 0, pressure: 0.1 + (i % 3) / 100 }));
		const top = corners(steps, 3).filter(({ x, y }) => y > 0.2 && x > 5 && x < 26).map(({ y }) => y);
		expect(top.length).toBeGreaterThan(5);
		expect(Math.max(...top) - Math.min(...top)).toBeLessThan(0.1);
	});
});

describe('dropRepeats', () => {
	const at = (...xs: number[]) => xs.map((x) => ({ clientX: x, clientY: x * 2 }));

	it('drops the end of the previous event when the next one starts with it', () => {
		expect(dropRepeats(at(1, 2, 3, 4), at(3, 4, 5, 6))).toEqual(at(5, 6));
		expect(dropRepeats(at(1, 2, 3, 4, 5, 6, 7), at(2, 3, 4, 5, 6, 7, 8))).toEqual(at(8));
	});

	it('recognises a repeat whose position differs by a rounding error', () => {
		expect(dropRepeats(at(1, 2, 3), at(2.01, 3.01, 4))).toEqual(at(4));
	});

	it('keeps a pen that goes back over its own line', () => {
		expect(dropRepeats(at(1, 2, 3), at(2, 1))).toEqual(at(2, 1));
		expect(dropRepeats(at(1, 2, 3), at(3, 2, 1))).toEqual(at(3, 2, 1));
	});

	it('keeps the samples of a pen that rests, whose pressure can still rise', () => {
		expect(dropRepeats(at(1, 1, 1), at(1, 1))).toEqual(at(1, 1));
	});

	it('keeps everything at the start of a stroke', () => {
		expect(dropRepeats([], at(1, 2))).toEqual(at(1, 2));
	});
});

describe('bounds', () => {
	it('includes the stroke width', () => {
		expect(strokeBounds(line([0.5, 0.5]), 4)).toEqual({ minX: -4, minY: -4, maxX: 14, maxY: 4 });
	});

	it('detects overlap and separation', () => {
		const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
		expect(intersects(a, { minX: 5, minY: 5, maxX: 20, maxY: 20 })).toBe(true);
		expect(intersects(a, { minX: 11, minY: 0, maxX: 20, maxY: 10 })).toBe(false);
	});
});

describe('appendSample', () => {
	it('rounds to what the file stores', () => {
		const samples: Sample[] = [];
		appendSample(samples, { x: 1.234, y: 5.678, pressure: 0.456 });
		expect(samples).toEqual([{ x: 1.2, y: 5.7, pressure: 0.46 }]);
	});

	it('merges samples that barely move and keeps the strongest pressure', () => {
		const samples: Sample[] = [];
		appendSample(samples, { x: 1, y: 1, pressure: 0.1 });
		appendSample(samples, { x: 1.2, y: 1, pressure: 0.6 });
		appendSample(samples, { x: 1.1, y: 1, pressure: 0.3 });
		appendSample(samples, { x: 5, y: 1, pressure: 0.2 });
		expect(samples).toEqual([{ x: 1, y: 1, pressure: 0.6 }, { x: 5, y: 1, pressure: 0.2 }]);
	});
});

describe('centreLine', () => {
	it('keeps the course of the pen with fewer points and about the width of the ink', () => {
		const wave = Array.from({ length: 100 }, (_, i) => ({ x: i, y: 10 * Math.sin(i / 8), pressure: 0.3 }));
		const { path, width } = centreLine('pen', wave, 4);
		const points = [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
		expect(points.length).toBeLessThan(40);
		for (const p of wave) expect(Math.min(...points.slice(1).map((b, i) => distanceToSegment(p, points[i] ?? b, b)))).toBeLessThan(0.51);
		expect(width).toBeCloseTo(3.2);
		expect(centreLine('highlighter', wave, 18).width).toBe(18);
	});

	it('still draws a dot', () => {
		expect(centreLine('pen', line([0.5]), 3).path).toBe('M0 0L0 0');
	});
});

describe('compactPath', () => {
	it.each([
		['a wave at the origin', (i: number) => ({ x: i * 2, y: Math.sin(i / 4) * 20 })],
		['a wave in the middle of the page', (i: number) => ({ x: 300.5 + i * 2, y: 1200.3 + Math.sin(i / 4) * 20 })],
		['long straight steps', (i: number) => ({ x: 20.4 + i * 10.6, y: 700.2 - i * 20.3 })],
	])('follows the drawn outline closely and without corners for %s', (_name, at) => {
		const samples = Array.from({ length: 60 }, (_, i) => ({ ...at(i), pressure: 0.3 + 0.3 * Math.sin(i / 9) }));
		const path = compactPath('pen', samples, 3);
		const drawn = trace(path);
		const outline = [...strokePath('pen', samples, 3).matchAll(/Q(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
		const gap = (p: Point) => Math.min(...drawn.map((a, i) => distanceToSegment(p, a, drawn[(i + 1) % drawn.length] ?? a)));
		expect(Math.max(...outline.map(gap))).toBeLessThan(0.15);
		expect(path.length).toBeLessThan(strokePath('pen', samples, 3).length / 4);
	});

	it('stays round when a small letter is enlarged', () => {
		const ring = Array.from({ length: 24 }, (_, i) => ({ x: 50 + 6 * Math.cos(i / 4), y: 50 + 6 * Math.sin(i / 4), pressure: 0.2 + i / 1000 }));
		const outer = trace(compactPath('pen', ring, 3)).filter((p) => Math.hypot(p.x - 50, p.y - 50) > 6.2);
		const turns = outer.slice(2).map((c, i) => {
			const [a, b] = [outer[i], outer[i + 1]] as [Point, Point];
			if (Math.hypot(b.x - a.x, b.y - a.y) > 1 || Math.hypot(c.x - b.x, c.y - b.y) > 1) return 0;
			const turn = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x);
			return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
		}).sort((a, b) => a - b);
		// Straight pieces turn by about 25 degrees at every corner of this ring.
		expect(((turns[Math.floor(turns.length * 0.9)] ?? 9) * 180) / Math.PI).toBeLessThan(12);
	});
});

/** Points along path data made of M, q and t, ten to a curve. */
function trace(path: string): Point[] {
	const points: Point[] = [];
	const [start, first, ...rest] = path.split(/[Mqtz]/).slice(1).flatMap((body) => {
		const n = [...body.matchAll(/-?\d+/g)].map((m) => Number(m[0]) * PATH_UNIT);
		return Array.from({ length: n.length / 2 }, (_, k) => ({ x: n[k * 2] ?? NaN, y: n[k * 2 + 1] ?? NaN }));
	});
	let at = start as Point;
	let control = { x: at.x + (first?.x ?? NaN), y: at.y + (first?.y ?? NaN) };
	rest.forEach((step, i) => {
		const from = at;
		if (i > 0) control = { x: 2 * from.x - control.x, y: 2 * from.y - control.y };
		const end = { x: from.x + step.x, y: from.y + step.y };
		for (let k = 1; k <= 10; k++) {
			const t = k / 10;
			const mix = (key: keyof Point) => (1 - t) ** 2 * from[key] + 2 * t * (1 - t) * control[key] + t * t * end[key];
			points.push({ x: mix('x'), y: mix('y') });
		}
		at = end;
	});
	return points;
}
