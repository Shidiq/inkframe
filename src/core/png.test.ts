import { expect, it } from 'vitest';
import { pngSize } from './png';

it('doubles the size of a page', () => {
	expect(pngSize({ width: 768, height: 512 })).toEqual({ width: 1536, height: 1024 });
});

it.each([
	[768, 20_000],
	[10_000, 10_000],
	[100, 60_000],
	[60_000, 1],
])('stays within what iOS can draw for %i x %i', (width, height) => {
	const size = pngSize({ width, height });
	expect(size.width * size.height).toBeLessThanOrEqual(16_000_000);
	expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(16_384);
	expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(1);
});
