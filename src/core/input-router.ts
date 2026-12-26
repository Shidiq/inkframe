import { type Camera, pan, pinch } from './camera';
import type { Point } from './geometry';

const PALM_GRACE_MS = 300;

export interface PointerInput extends Point {
	pointerType: string;
	id: number;
	/** Event timestamp in milliseconds. */
	time: number;
}

export interface InputTarget<E extends PointerInput> {
	/** Smallest zoom a pinch may reach. */
	minScale(): number;
	getCamera(): Camera;
	setCamera(camera: Camera): void;
	beginStroke(event: E): void;
	extendStroke(event: E): void;
	endStroke(): void;
}

/** Decides whether a pointer draws, navigates, or is a palm to ignore. */
export class InputRouter<E extends PointerInput = PointerInput> {
	private drawingId: number | null = null;
	private lastPenTime = -Infinity;
	/** Accepted touches only. A rejected touch never enters, so it stays ignored until it lifts. */
	private touches = new Map<number, Point>();
	private cameraBeforeGesture: Camera | null = null;

	constructor(private target: InputTarget<E>) {}

	down(event: E): void {
		if (event.pointerType === 'touch') {
			this.touchDown(event);
			return;
		}
		if (this.drawingId !== null) this.target.endStroke();
		this.cancelGesture();
		this.drawingId = event.id;
		this.target.beginStroke(event);
	}

	move(event: E): void {
		if (event.pointerType === 'touch') {
			this.touchMove(event);
		} else if (event.id === this.drawingId) {
			this.target.extendStroke(event);
		}
	}

	/** Handles pointerup and pointercancel alike: a cancelled stroke keeps its ink. */
	up(event: E): void {
		if (event.pointerType === 'touch') {
			this.touches.delete(event.id);
		} else if (event.id === this.drawingId) {
			this.drawingId = null;
			if (event.pointerType === 'pen') this.lastPenTime = event.time;
			this.target.endStroke();
		}
	}

	private touchDown(event: E): void {
		if (this.drawingId !== null || event.time - this.lastPenTime < PALM_GRACE_MS) return;
		if (this.touches.size === 0) this.cameraBeforeGesture = this.target.getCamera();
		this.touches.set(event.id, { x: event.x, y: event.y });
	}

	private touchMove(event: E): void {
		const previous = this.touches.get(event.id);
		if (!previous) return;
		const from = this.firstTwo();
		this.touches.set(event.id, { x: event.x, y: event.y });
		const to = this.firstTwo();
		const camera = this.target.getCamera();
		this.target.setCamera(from && to
			? pinch(camera, from, to, this.target.minScale())
			: pan(camera, event.x - previous.x, event.y - previous.y));
	}

	private firstTwo(): [Point, Point] | null {
		const [a, b] = [...this.touches.values()];
		return a && b ? [a, b] : null;
	}

	private cancelGesture(): void {
		if (this.touches.size > 0 && this.cameraBeforeGesture) {
			this.target.setCamera(this.cameraBeforeGesture);
		}
		this.touches.clear();
	}
}
