// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type Brush, InkSurface } from './ink-surface';
import { type Scene, type Stroke, newInfiniteScene, newScene } from './scene';
import { textOf } from './text';

const PEN: Brush = { tool: 'pen', color: '#000000', size: 3 };
const TEXT: Brush = { tool: 'text', color: '#000000', size: 20 };

let commits: Scene[];
let surface: InkSurface;
let canvas: HTMLElement;

function open(scene: Scene, brush: Brush): void {
	const host = document.body.appendChild(document.createElement('div'));
	Object.defineProperties(host, { clientWidth: { value: 768 }, clientHeight: { value: 600 } });
	surface = new InkSurface(host, scene, (next) => commits.push(next));
	surface.brush = brush;
	canvas = host.querySelectorAll('canvas')[1]!;
	canvas.setPointerCapture = () => {};
}

const pen = (type: string, clientX: number, clientY: number) =>
	canvas.dispatchEvent(new PointerEvent(type, { pointerType: 'pen', pointerId: 1, clientX, clientY, pressure: 0.5 }));

beforeEach(() => {
	document.body.textContent = '';
	commits = [];
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

describe('the frame', () => {
	beforeEach(() => {
		open(newInfiniteScene(), PEN);
		surface.framing = true;
	});

	it('keeps following the ink after a tap that moves nothing', () => {
		pen('pointerdown', 384, 300);
		pen('pointermove', 385, 301);
		pen('pointerup', 385, 301);
		expect(commits).toEqual([]);
	});

	it('moves with the pen', () => {
		pen('pointerdown', 384, 300);
		pen('pointermove', 484, 300);
		pen('pointerup', 484, 300);
		expect(commits).toMatchObject([{ frame: { y: 0 } }]);
	});
});

it.each(['lasso', 'eraser'] as const)('keeps a stroke when the tool changes to the %s before the pen lifts', (tool) => {
	open(newScene(), PEN);
	pen('pointerdown', 100, 100);
	pen('pointermove', 200, 100);
	surface.brush = { tool };
	pen('pointermove', 201, 100);
	pen('pointerup', 201, 100);
	expect(commits.pop()?.strokes).toMatchObject([{ tool: 'pen', samples: [{ x: 100 }, { x: 200 }] }]);
});

it('does not double a text that is being edited when the file is loaded again', () => {
	const text = (): Stroke => ({ tool: 'text', color: '#000000', size: 20, lines: ['lama'], samples: [{ x: 100, y: 100, pressure: 0 }, { x: 140, y: 125, pressure: 0 }] });
	open({ ...newScene(), strokes: [text()] }, TEXT);
	pen('pointerdown', 110, 110);
	pen('pointerup', 110, 110);
	const field = document.querySelector('textarea')!;
	field.value = 'baru';
	field.dispatchEvent(new Event('input'));
	surface.show({ ...newScene(), strokes: [text()] });
	surface.finishText();
	expect(commits.pop()?.strokes.map(textOf)).toEqual(['baru']);
});

it('selects what a loop goes around', () => {
	const at = (x: number): Stroke => ({ tool: 'pen', color: '#000000', size: 3, samples: [{ x, y: 200, pressure: 0.5 }, { x: x + 20, y: 210, pressure: 0.5 }] });
	const [inside, outside] = [at(200), at(500)];
	open({ ...newScene(), strokes: [inside, outside] }, { tool: 'lasso' });
	pen('pointerdown', 290, 205);
	for (let angle = 0; angle < 2 * Math.PI; angle += 0.01) pen('pointermove', 210 + 80 * Math.cos(angle), 205 + 80 * Math.sin(angle));
	pen('pointerup', 290, 205);
	expect(surface.selection).toEqual([inside]);
});
