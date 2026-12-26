import { type Camera, pan, pinch } from './camera';
import type { Point } from './geometry';

const PALM_GRACE_MS = 300;
/** A finger that stays longer, or moves further in screen pixels, does not tap. */
const TAP_MS = 300;
const TAP_REACH = 8;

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
	/** One finger touched briefly without moving. */
	tap(point: Point): void;
}

/** Decides whether a pointer draws, navigates, or is a palm to ignore. */
export class InputRouter<E extends PointerInput = PointerInput> {
	private drawingId: number | null = null;
	private lastPenTime = -Infinity;
	/** Accepted touches only. A rejected touch never enters, so it stays ignored until it lifts. */
	private touches = new Map<number, Point>();
	private cameraBeforeGesture: Camera | null = null;
	/** The only finger so far, while it can still turn out to be a tap. */
	private tapping: PointerInput | null = null;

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

	/** A cancelled stroke keeps its ink. */
	up(event: E, isCancelled = false): void {
		if (event.pointerType === 'touch') {
			this.touches.delete(event.id);
			const { tapping } = this;
			if (tapping?.id !== event.id) return;
			this.tapping = null;
			if (!isCancelled && event.time - tapping.time <= TAP_MS) this.target.tap({ x: event.x, y: event.y });
		} else if (event.id === this.drawingId) {
			this.drawingId = null;
			if (event.pointerType === 'pen') this.lastPenTime = event.time;
			this.target.endStroke();
		}
	}

	private touchDown(event: E): void {
		if (this.drawingId !== null || event.time - this.lastPenTime < PALM_GRACE_MS) return;
		const isFirst = this.touches.size === 0;
		if (isFirst) this.cameraBeforeGesture = this.target.getCamera();
		this.tapping = isFirst ? event : null;
		this.touches.set(event.id, { x: event.x, y: event.y });
	}

	private touchMove(event: E): void {
		const previous = this.touches.get(event.id);
		if (!previous) return;
		if (this.tapping && Math.hypot(event.x - this.tapping.x, event.y - this.tapping.y) > TAP_REACH) this.tapping = null;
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
		this.tapping = null;
	}
}
