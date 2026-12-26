import { describe, expect, it } from 'vitest';
import { clampToPage, fitScale, resizeCamera } from './page';

const page = { width: 768, height: 1000 };
const view = { width: 1536, height: 600 };

describe('clampToPage', () => {
	it('never shows space beside the page', () => {
		expect(clampToPage({ x: 50, y: 0, scale: 4 }, page, view).x).toBe(0);
		expect(clampToPage({ x: -9999, y: 0, scale: 4 }, page, view).x).toBe(1536 - 768 * 4);
	});

	it('never zooms out past fit to width', () => {
		expect(clampToPage({ x: 30, y: 0, scale: 0.5 }, page, view)).toEqual({ x: 0, y: 0, scale: fitScale(page, view) });
	});

	it('stops at the top and leaves room below the bottom', () => {
		expect(clampToPage({ x: 0, y: 80, scale: 2 }, page, view).y).toBe(0);
		expect(clampToPage({ x: 0, y: -9999, scale: 2 }, page, view).y).toBe(300 - 2000);
	});

	it('keeps a page shorter than the view at the top', () => {
		expect(clampToPage({ x: 0, y: -50, scale: 2 }, { width: 768, height: 100 }, view).y).toBe(0);
	});
});

describe('resizeCamera', () => {
	it('stays fitted and keeps the reading position when the device rotates', () => {
		const next = resizeCamera({ x: 0, y: -400, scale: 2 }, page, view, { width: 768, height: 900 });
		expect(next).toEqual({ x: 0, y: -200, scale: 1 });
	});

	it('keeps a manual zoom', () => {
		expect(resizeCamera({ x: -10, y: -10, scale: 3 }, page, view, { width: 768, height: 900 }).scale).toBe(3);
	});
});
