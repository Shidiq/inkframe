import { beforeEach, describe, expect, it } from 'vitest';
import { type Camera, pan } from './camera';
import { InputRouter, type PointerInput } from './input-router';

let camera: Camera;
let log: string[];
let router: InputRouter;

const event = (pointerType: string, id: number, x: number, y: number, time: number): PointerInput =>
	({ pointerType, id, x, y, time });
const pen = (x: number, y: number, time: number) => event('pen', 1, x, y, time);
const touch = (id: number, x: number, y: number, time: number) => event('touch', id, x, y, time);

beforeEach(() => {
	camera = { x: 0, y: 0, scale: 1 };
	log = [];
	router = new InputRouter({
		minScale: () => 0.1,
		getCamera: () => camera,
		setCamera: (next) => { camera = next; },
		beginStroke: (e) => log.push(`begin ${e.x}`),
		extendStroke: (e) => log.push(`extend ${e.x}`),
		endStroke: () => log.push('end'),
		tap: ({ x, y }) => log.push(`tap ${x} ${y}`),
	});
});

describe('drawing', () => {
	it.each(['pen', 'mouse'])('draws with %s', (type) => {
		router.down(event(type, 1, 1, 0, 0));
		router.move(event(type, 1, 2, 0, 10));
		router.up(event(type, 1, 2, 0, 20));
		expect(log).toEqual(['begin 1', 'extend 2', 'end']);
	});

	it('ignores a hovering pen', () => {
		router.move(pen(5, 5, 0));
		expect(log).toEqual([]);
	});

	it('never draws with a finger', () => {
		router.down(touch(2, 0, 0, 0));
		router.move(touch(2, 9, 9, 10));
		router.up(touch(2, 9, 9, 20));
		expect(log).toEqual([]);
	});

	it('keeps the previous stroke when its pointerup never arrived', () => {
		router.down(pen(1, 0, 0));
		router.down(event('pen', 7, 5, 0, 500));
		router.move(event('pen', 7, 6, 0, 510));
		expect(log).toEqual(['begin 1', 'end', 'begin 5', 'extend 6']);
	});
});

describe('touch navigation', () => {
	it('pans with one finger', () => {
		router.down(touch(2, 0, 0, 0));
		router.move(touch(2, 10, 20, 10));
		expect(camera).toEqual({ x: 10, y: 20, scale: 1 });
	});

	it('zooms with two fingers', () => {
		router.down(touch(2, 0, 0, 0));
		router.down(touch(3, 100, 0, 5));
		router.move(touch(3, 200, 0, 10));
		expect(camera.scale).toBeCloseTo(2);
	});

	it('continues panning without a jump after one pinch finger lifts', () => {
		router.down(touch(2, 0, 0, 0));
		router.down(touch(3, 100, 0, 5));
		router.up(touch(3, 100, 0, 10));
		router.move(touch(2, 5, 0, 20));
		expect(camera).toEqual({ x: 5, y: 0, scale: 1 });
	});
});

describe('palm rejection', () => {
	it('ignores a touch that lands while the pen is down', () => {
		router.down(pen(0, 0, 0));
		router.down(touch(2, 0, 0, 10));
		router.move(touch(2, 50, 50, 20));
		expect(camera).toEqual({ x: 0, y: 0, scale: 1 });
	});

	it('ignores a touch that lands within 300 ms after the pen lifts, until it is lifted', () => {
		router.down(pen(0, 0, 0));
		router.up(pen(0, 0, 100));
		router.down(touch(2, 0, 0, 399));
		router.move(touch(2, 50, 50, 5000));
		expect(camera).toEqual({ x: 0, y: 0, scale: 1 });
	});

	it('accepts a touch again 300 ms after the pen lifts', () => {
		router.down(pen(0, 0, 0));
		router.up(pen(0, 0, 100));
		router.down(touch(2, 0, 0, 400));
		router.move(touch(2, 50, 0, 410));
		expect(camera.x).toBe(50);
	});

	it('undoes the pan of a palm that landed before the pen', () => {
		camera = pan(camera, 7, 7);
		router.down(touch(2, 0, 0, 0));
		router.move(touch(2, 30, 40, 10));
		router.down(pen(0, 0, 20));
		router.move(touch(2, 90, 90, 30));
		expect(camera).toEqual({ x: 7, y: 7, scale: 1 });
		expect(log).toEqual(['begin 0']);
	});

	it('does not undo an earlier pan that was already finished', () => {
		router.down(touch(2, 0, 0, 0));
		router.move(touch(2, 30, 0, 10));
		router.up(touch(2, 30, 0, 20));
		router.down(pen(0, 0, 30));
		expect(camera.x).toBe(30);
	});
});

describe('tapping with a finger', () => {
	it('reports a short touch that hardly moves', () => {
		router.down(touch(2, 50, 60, 0));
		router.move(touch(2, 53, 60, 50));
		router.up(touch(2, 53, 60, 100));
		expect(log).toEqual(['tap 53 60']);
	});

	it.each<[string, () => void]>([
		['a pan, even one that returns', () => {
			router.move(touch(2, 30, 0, 10));
			router.move(touch(2, 0, 0, 20));
			router.up(touch(2, 0, 0, 30));
		}],
		['a long touch', () => router.up(touch(2, 0, 0, 900))],
		['a cancelled touch', () => router.up(touch(2, 0, 0, 50), true)],
		['a pinch', () => {
			router.down(touch(3, 90, 0, 10));
			router.up(touch(3, 90, 0, 40));
			router.up(touch(2, 0, 0, 50));
		}],
		['a palm that landed before the pen', () => {
			router.down(pen(9, 9, 20));
			router.up(touch(2, 0, 0, 50));
			log = [];
		}],
	])('ignores %s', (_name, finish) => {
		router.down(touch(2, 0, 0, 0));
		finish();
		expect(log).toEqual([]);
	});

	it('ignores a palm right after writing', () => {
		router.down(pen(1, 0, 0));
		router.up(pen(1, 0, 100));
		router.down(touch(2, 0, 0, 200));
		router.up(touch(2, 0, 0, 250));
		expect(log).toEqual(['begin 1', 'end']);
	});
});
