import { type Camera, MIN_SCALE, fitArea, pan, toWorld, zoomAt } from './camera';
import { DARK_RULE_COLOR, shownColor } from './dark';
import { hitsStroke } from './eraser';
import { type Grip, dragFrame, gripAt } from './frame';
import { type Point, type Rect, type Size, simplify } from './geometry';
import { HIGHLIGHTER_OPACITY, PAPER, RULE_COLOR, backgroundPath } from './ink-svg';
import { type Picture, placeImage } from './image';
import { InputRouter, type PointerInput } from './input-router';
import { noteLinkIn } from './note-link';
import { clampToPage, fitScale, resizeCamera } from './page';
import { LINE_SPACING, type Scene, type Stroke, addStroke, boundsOf, sceneArea, withStrokes } from './scene';
import { type Transform, moveWithin, replaceStrokes, scaleWithin, selectionArea, strokeAt, strokesInside, transformStroke } from './selection';
import { type Kind, LAYERS, type Layer, type ShapeTool, type TextTool, drawnShape, isBox, isShape, isText, kindOf, shapePath } from './shape';
import { type Sample, appendSample, centreLine, dropRepeats, intersects, strokeBounds, strokePath, toBounds } from './stroke';
import { FONT, LINE_HEIGHT, boxOf, fitText, lineWidth, newText, paddingOf, putText, textColor, textLines, textOf } from './text';

const ERASER_RADIUS = 10;
/** How far from a frame edge, in screen pixels, a pen still takes hold of it. */
const GRIP_REACH = 22;
/** A pen that moves less than this, in screen pixels, only taps. */
const TAP_SLOP = 5;
const COPY_OFFSET = 24;
/** Room between the selected ink and its box, in screen pixels. */
const SELECTION_GAP = 10;
/** Room kept above and below text that is being typed, in screen pixels. */
const TEXT_GAP = 16;
const LOOP_COLOR = '#000000';
/** Below this zoom strokes are a pixel or two wide, and drawing them as lines is far quicker. */
const FAR_SCALE = 0.3;
/** Rules closer together on screen than this are thinned out. */
const MIN_RULE_GAP = 8;
/** iOS limits canvas memory, and a third pixel per point is not visible in handwriting. */
const MAX_PIXEL_RATIO = 2;
/** More than any overlap seen between two lists of coalesced events. */
const RECENT_EVENTS = 32;

export type Brush = { tool: Kind | ShapeTool; color: string; size: number } | { tool: 'eraser' | 'lasso' };

interface SurfaceInput extends PointerInput {
	source: PointerEvent;
}

interface FrameDrag {
	grip: Grip | null;
	start: Point;
	from: Rect;
	to: Rect;
}

interface SelectionDrag {
	grip: Grip;
	start: Point;
	area: Rect;
	/** Null until the pen has clearly moved. */
	transform: Transform | null;
}

interface TextEdit {
	field: HTMLTextAreaElement;
	/** Null for text that is not in the scene yet. */
	original: Stroke | null;
	item: Stroke;
}

/** Two stacked canvases: `wet` holds the stroke being drawn, `dry` the page and finished ink. */
export class InkSurface {
	/** Called when strokes are selected or text is edited, or no longer. */
	onSelect: () => void = () => {};
	/** Called with the target of a [[link]] that a finger tapped. */
	onLink: (link: string) => void = () => {};
	/** Read out for the field in which text is typed. */
	textLabel = '';

	private activeBrush: Brush = { tool: 'eraser' };
	private darkPaperColor: string | null = null;

	private dry: HTMLCanvasElement;
	private wet: HTMLCanvasElement;
	private camera: Camera = { x: 0, y: 0, scale: 1 };
	private view: Size = { width: 0, height: 0 };
	private frameEl: HTMLElement;
	private frameDrag: FrameDrag | null = null;
	private adjustsFrame = false;
	private selected: ReadonlySet<Stroke> = new Set();
	private selectionEl: HTMLElement;
	private selectionDrag: SelectionDrag | null = null;
	private loop: Point[] = [];
	private textEdit: TextEdit | null = null;
	private outlines = new WeakMap<Stroke, Path2D>();
	private lines = new WeakMap<Stroke, { path: Path2D; width: number }>();
	private images = new Map<string, HTMLImageElement>();
	/** Off from a change of tool until the pen lifts. */
	private follows = false;
	private samples: Sample[] = [];
	private predicted: Sample[] = [];
	private recent: PointerEvent[] = [];
	private erased = new Set<Stroke>();
	private eraserAt: Point | null = null;
	private dryDirty = false;
	private pixelRatio = 1;
	private frame = 0;
	private listeners = new AbortController();
	private resizeObserver: ResizeObserver;

	/** `onChange` receives the scene after each finished stroke or erasing gesture. */
	constructor(private container: HTMLElement, private scene: Scene, private onChange: (scene: Scene) => void) {
		this.dry = this.addCanvas();
		this.wet = this.addCanvas();
		this.frameEl = this.addBox('inkframe-frame');
		this.selectionEl = this.addBox('inkframe-selection');

		const router = new InputRouter<SurfaceInput>({
			minScale: () => this.minScale(),
			getCamera: () => this.camera,
			setCamera: (camera) => this.setCamera(camera),
			beginStroke: (event) => {
				this.follows = true;
				this.draw(event.source);
			},
			extendStroke: (event) => {
				if (this.follows) this.draw(event.source);
			},
			endStroke: () => this.finish(),
			tap: (point) => this.followLink(point),
		});

		const { signal } = this.listeners;
		this.wet.addEventListener('pointerdown', (event) => {
			if (event.pointerType === 'mouse' && event.button !== 0) return;
			if (this.textEdit) {
				this.finishText();
				// Without this, the tap that ends typing would also start a new note or draw a dot.
				if (event.pointerType !== 'touch') return;
			}
			this.wet.setPointerCapture(event.pointerId);
			router.down(this.toInput(event));
		}, { signal });
		this.wet.addEventListener('pointermove', (event) => router.move(this.toInput(event)), { signal });
		this.wet.addEventListener('pointerup', (event) => router.up(this.toInput(event)), { signal });
		this.wet.addEventListener('pointercancel', (event) => router.up(this.toInput(event), true), { signal });

		// Scribble on iPadOS swallows pen strokes that look like handwriting unless the touch
		// events are cancelled. Stopping them also keeps Obsidian's swipe gestures out.
		const claimTouch = (event: TouchEvent) => {
			event.preventDefault();
			event.stopPropagation();
		};
		this.wet.addEventListener('touchstart', claimTouch, { signal, passive: false });
		this.wet.addEventListener('touchmove', claimTouch, { signal, passive: false });
		this.wet.addEventListener('wheel', (event) => this.onWheel(event), { signal, passive: false });

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.resize();
	}

	destroy(): void {
		this.finishText();
		this.listeners.abort();
		this.resizeObserver.disconnect();
		this.window.cancelAnimationFrame(this.frame);
		this.dry.remove();
		this.wet.remove();
		this.frameEl.remove();
		this.selectionEl.remove();
	}

	show(scene: Scene): void {
		const previous = this.scene;
		if (scene === previous) return;
		this.scene = scene;
		const original = this.textEdit?.original;
		if (this.textEdit && original && !scene.strokes.includes(original)) {
			// A file that is loaded again has the same text as a new object.
			const text = JSON.stringify(original);
			this.textEdit.original = scene.strokes.find((stroke) => stroke.tool === original.tool && JSON.stringify(stroke) === text) ?? null;
		}
		if (this.selected.size > 0) {
			const present = new Set(scene.strokes);
			this.select([...this.selected].filter((stroke) => present.has(stroke)));
		}
		// Before the first layout there is no view to fit to; resize() does it later.
		if (this.view.width === 0) return;
		if (scene.mode !== previous.mode) {
			this.setCamera(this.home());
		} else if (scene.mode === 'page' && previous.mode === 'page' && scene.width !== previous.width
			&& this.camera.scale <= fitScale(previous, this.view)) {
			this.setCamera({ ...this.camera, scale: fitScale(scene, this.view) });
		} else {
			this.setCamera(this.camera);
		}
	}

	get brush(): Brush {
		return this.activeBrush;
	}

	set brush(brush: Brush) {
		if (brush.tool !== this.activeBrush.tool) {
			// The pen can still be down, and its ink belongs to the old tool.
			this.finish();
			this.follows = false;
			this.finishText();
		}
		this.activeBrush = brush;
		if (brush.tool !== 'lasso') this.select([]);
	}

	get selection(): readonly Stroke[] {
		return [...this.selected];
	}

	/** What a colour or size applies to: the text being typed, or else the selection. */
	get styled(): readonly Stroke[] {
		return this.textEdit ? [this.textEdit.item] : this.selection;
	}

	get isTyping(): boolean {
		return this.textEdit !== null;
	}

	/** Adds an image to what is in view and selects it, to be moved or resized. */
	addPicture({ source, ...size }: Picture): void {
		const item = placeImage(this.scene, source, size, this.visibleArea());
		this.selected = new Set([item]);
		this.commit(addStroke(this.scene, item));
		this.onSelect();
	}

	/** Adds a line of text to what is in view and selects it. */
	addText(brush: { tool: TextTool; color: string; size: number }, text: string): void {
		const { x, y, width, height } = this.visibleArea();
		const item = fitText(newText(this.scene, brush, { x: x + width / 4, y: y + height / 2 }), text, this.scene);
		this.selected = new Set([item]);
		this.commit(addStroke(this.scene, item));
		this.onSelect();
	}

	/** The [[link]] in the only selected object. */
	get selectedLink(): string | null {
		const [item, ...others] = this.selection;
		return item && others.length === 0 ? noteLinkIn(textOf(item)) : null;
	}

	private followLink(point: Point): void {
		const item = this.topmostAt(toWorld(this.camera, point));
		const link = item && noteLinkIn(textOf(item));
		if (link) this.onLink(link);
	}

	/** The colour of dark paper, on which ink turns light, or null for white paper. */
	set darkPaper(color: string | null) {
		if (color === this.darkPaperColor) return;
		this.darkPaperColor = color;
		this.container.classList.toggle('is-dark-paper', this.isDark);
		this.dryDirty = true;
		this.schedule();
	}

	private get isDark(): boolean {
		return this.darkPaperColor !== null;
	}

	deleteSelection(): void {
		if (this.selected.size > 0) this.commit({ ...this.scene, strokes: this.scene.strokes.filter((stroke) => !this.selected.has(stroke)) });
	}

	duplicateSelection(): void {
		const offset = moveWithin(this.scene, this.selection, COPY_OFFSET, COPY_OFFSET);
		const copies = this.selection.map((stroke) => transformStroke(stroke, offset));
		this.selected = new Set(copies);
		this.commit(withStrokes(this.scene, [...this.scene.strokes, ...copies], copies));
	}

	/** Each kind has its own colours and sizes, so only strokes of one change. Pen and text share their colours. */
	restyle(kind: Kind, style: { color?: string; size?: number }): void {
		const inks: readonly Kind[] = ['pen', 'text'];
		const kinds: readonly Layer[] = style.color && inks.includes(kind) ? inks : [kind];
		const change = (stroke: Stroke): Stroke => {
			if (!kinds.includes(kindOf(stroke.tool))) return stroke;
			const next = { ...stroke, ...style };
			return isText(next.tool) && style.size ? fitText(next, textOf(next), this.scene) : next;
		};
		if (this.textEdit) this.updateText(change(this.textEdit.item));
		else this.replaceSelection(change);
	}

	private replaceSelection(change: (stroke: Stroke) => Stroke): void {
		const changed = new Map(this.selection.map((stroke) => [stroke, change(stroke)]));
		this.selected = new Set(changed.values());
		this.commit(replaceStrokes(this.scene, changed));
	}

	private select(strokes: readonly Stroke[]): void {
		if (strokes.length === 0 && this.selected.size === 0) return;
		// Strokes hidden while they were dragged have to come back.
		if (this.selectionDrag?.transform) this.dryDirty = true;
		this.selectionDrag = null;
		this.selected = new Set(strokes);
		this.schedule();
		this.onSelect();
	}

	/** While on, the pen moves and resizes the frame instead of drawing. A page has no frame. */
	get framing(): boolean {
		return this.adjustsFrame && this.scene.mode === 'infinite';
	}

	set framing(on: boolean) {
		this.adjustsFrame = on;
		if (on) {
			this.finishText();
			this.select([]);
		}
		this.schedule();
	}

	showArea(area: Rect): void {
		this.setCamera(fitArea(area, this.view));
	}

	/** Where a drawing opens: a page at full width, a canvas with its frame in the middle. */
	private home(): Camera {
		return this.scene.mode === 'page'
			? { x: 0, y: 0, scale: fitScale(this.scene, this.view) }
			: fitArea(sceneArea(this.scene), this.view);
	}

	private visibleArea(): Rect {
		const { scale } = this.camera;
		return { ...toWorld(this.camera, { x: 0, y: 0 }), width: this.view.width / scale, height: this.view.height / scale };
	}

	private minScale(): number {
		return this.scene.mode === 'page' ? fitScale(this.scene, this.view) : MIN_SCALE;
	}

	/** Looked up each time because Obsidian can move the view to a popout window. */
	private get window(): Window {
		return this.container.ownerDocument.defaultView ?? window;
	}

	private addCanvas(): HTMLCanvasElement {
		const canvas = this.container.ownerDocument.createElement('canvas');
		canvas.className = 'inkframe-canvas';
		this.container.appendChild(canvas);
		return canvas;
	}

	private addBox(className: string): HTMLElement {
		const doc = this.container.ownerDocument;
		const box = doc.createElement('div');
		box.className = `inkframe-box ${className}`;
		for (const corner of ['nw', 'ne', 'sw', 'se']) {
			const handle = doc.createElement('span');
			handle.className = `inkframe-handle inkframe-handle-${corner}`;
			box.appendChild(handle);
		}
		this.container.appendChild(box);
		return box;
	}

	private toInput(event: PointerEvent): SurfaceInput {
		return {
			...this.eventPoint(event),
			pointerType: event.pointerType,
			id: event.pointerId,
			time: event.timeStamp,
			source: event,
		};
	}

	private eventPoint(event: MouseEvent): Point {
		const rect = this.wet.getBoundingClientRect();
		return { x: event.clientX - rect.left, y: event.clientY - rect.top };
	}

	/** The page has no ink beside or above it, so a pen leaving it draws along the edge. */
	private toSample(event: PointerEvent): Sample {
		const { x, y } = toWorld(this.camera, this.eventPoint(event));
		const { pressure } = event;
		return this.scene.mode === 'page' ? { x: Math.min(this.scene.width, Math.max(0, x)), y: Math.max(0, y), pressure } : { x, y, pressure };
	}

	private draw(event: PointerEvent): void {
		// Neither method exists on older WebKit, and the list can be empty where they do.
		const optional: Partial<PointerEvent> = event;
		const coalesced = optional.getCoalescedEvents?.() ?? [];
		const fresh = dropRepeats(this.recent, coalesced.length > 0 ? coalesced : [event]);
		this.recent = [...this.recent, ...fresh].slice(-RECENT_EVENTS);
		const samples = fresh.map((e) => this.toSample(e));
		if (this.framing) {
			for (const sample of samples) this.moveFrame(sample);
		} else if (this.brush.tool === 'eraser') {
			for (const sample of samples) this.eraseTo(sample);
		} else if (this.brush.tool === 'lasso') {
			for (const sample of samples) this.useLasso(sample);
		} else {
			for (const sample of samples) appendSample(this.samples, sample);
			this.predicted = (optional.getPredictedEvents?.() ?? []).map((e) => this.toSample(e));
		}
		this.schedule();
	}

	private moveFrame(point: Point): void {
		if (!this.frameDrag) {
			const from = sceneArea(this.scene);
			this.frameDrag = { grip: gripAt(from, point, GRIP_REACH / this.camera.scale), start: point, from, to: from };
		}
		const { grip, start, from, to } = this.frameDrag;
		const [dx, dy] = [point.x - start.x, point.y - start.y];
		// A tap must not fix a frame that follows the ink.
		if (!grip || (to === from && Math.hypot(dx, dy) * this.camera.scale < TAP_SLOP)) return;
		this.frameDrag.to = dragFrame(from, grip, dx, dy);
	}

	/** Starting on the selection drags it; starting anywhere else draws a new loop. */
	private useLasso(point: Point): void {
		if (!this.selectionDrag && this.loop.length === 0) {
			const area = selectionArea(this.selection);
			const { scale } = this.camera;
			const grip = area && gripAt(expand(area, SELECTION_GAP / scale), point, GRIP_REACH / scale);
			if (area && grip) {
				this.selectionDrag = { grip, start: point, area, transform: null };
				return;
			}
			this.select([]);
		}
		const drag = this.selectionDrag;
		if (!drag) {
			this.loop.push(point);
			return;
		}
		const [dx, dy] = [point.x - drag.start.x, point.y - drag.start.y];
		if (!drag.transform) {
			if (Math.hypot(dx, dy) * this.camera.scale < TAP_SLOP) return;
			this.dryDirty = true;
		}
		const { left, right, top, bottom } = drag.grip;
		drag.transform = left !== right && top !== bottom
			? scaleWithin(this.scene, this.selection, drag.area, drag.grip, dx, dy)
			: moveWithin(this.scene, this.selection, dx, dy);
	}

	private topmostAt(point: Point, strokes = this.scene.strokes): Stroke | null {
		return strokeAt(strokes, point, ERASER_RADIUS / this.camera.scale);
	}

	/** Has to run within the event of the tap, or iPadOS keeps its keyboard hidden. */
	private editText(original: Stroke | null, item: Stroke): void {
		const field = this.container.ownerDocument.createElement('textarea');
		field.className = `inkframe-text inkframe-text-${item.tool}`;
		field.value = textOf(item);
		field.spellcheck = false;
		field.setAttribute('aria-label', this.textLabel);
		field.addEventListener('input', () => {
			if (this.textEdit) this.updateText(fitText(this.textEdit.item, field.value, this.scene));
		});
		field.addEventListener('blur', () => this.finishText());
		field.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape' || event.isComposing) return;
			event.stopPropagation();
			this.finishText();
		});
		// Obsidian opens its sidebars on a swipe.
		for (const type of ['touchstart', 'touchmove']) field.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
		this.select([]);
		this.textEdit = { field, original, item };
		this.container.appendChild(field);
		this.updateText(item);
		field.focus({ preventScroll: true });
		field.setSelectionRange(field.value.length, field.value.length);
		this.dryDirty = true;
		this.schedule();
		this.onSelect();
	}

	private updateText(item: Stroke): void {
		if (!this.textEdit) return;
		this.textEdit.item = item;
		this.placeText();
		this.revealText();
	}

	/** Laid out in the units of the drawing and then scaled, so lines break alike at every zoom. */
	private placeText(): void {
		if (!this.textEdit) return;
		const { item, field: { style } } = this.textEdit;
		const { x, y, height } = boxOf(item);
		const { camera } = this;
		const padding = paddingOf(item);
		style.transform = `translate(${x * camera.scale + camera.x}px, ${y * camera.scale + camera.y}px) scale(${camera.scale})`;
		style.width = `${lineWidth(item, this.scene) + padding * 2 + 1}px`;
		style.height = `${height}px`;
		style.padding = `${padding}px`;
		style.font = `${item.size}px/${LINE_HEIGHT} ${FONT}`;
		style.color = this.textColor(item);
		style.backgroundColor = item.tool === 'note' ? item.color : 'transparent';
	}

	/** Scrolls to the text when the keyboard has made the view smaller or the text has grown. */
	private revealText(): void {
		if (!this.textEdit) return;
		const { y, height } = boxOf(this.textEdit.item);
		const top = y * this.camera.scale + this.camera.y - TEXT_GAP;
		const bottom = top + height * this.camera.scale + TEXT_GAP * 2;
		const down = bottom > this.view.height ? this.view.height - bottom : Math.max(0, -top);
		if (down === 0) return;
		// Past the end of the page if need be; finishText() scrolls back.
		this.camera = pan(this.camera, 0, down);
		this.dryDirty = true;
		this.schedule();
	}

	/** Ends typing and keeps what was typed. */
	finishText(): void {
		if (!this.textEdit) return;
		const { field, original, item } = this.textEdit;
		// First, because removing a focused field makes it blur.
		this.textEdit = null;
		field.remove();
		const next = item === original ? this.scene : putText(this.scene, original, item);
		if (this.brush.tool === 'lasso' && next.strokes.includes(item)) this.selected = new Set([item]);
		if (next !== this.scene) this.commit(next);
		this.setCamera(this.camera);
		this.onSelect();
	}

	private finishLoop(loop: Point[]): void {
		const [first] = loop;
		if (!first) return;
		const slop = TAP_SLOP / this.camera.scale;
		if (loop.every((point) => Math.hypot(point.x - first.x, point.y - first.y) < slop)) {
			const stroke = this.topmostAt(first);
			this.select(stroke ? [stroke] : []);
		} else {
			// To the nearest pixel, because every point of the ink is compared with every side.
			this.select(strokesInside(this.scene.strokes, simplify(loop, 1 / this.camera.scale)));
		}
	}

	private eraseTo(point: Point): void {
		const from = this.eraserAt ?? point;
		const radius = ERASER_RADIUS / this.camera.scale;
		const area = strokeBounds([from, point], radius);
		for (const stroke of this.scene.strokes) {
			// Text and images are easily lost to an eraser meant for the ink on them.
			if (this.erased.has(stroke) || isBox(stroke.tool) || !intersects(boundsOf(stroke), area)) continue;
			if (hitsStroke(stroke, from, point, radius)) {
				this.erased.add(stroke);
				this.dryDirty = true;
			}
		}
		this.eraserAt = point;
	}

	/** Ends whichever gesture is active. */
	private finish(): void {
		const { samples, brush, frameDrag, selectionDrag, loop } = this;
		this.samples = [];
		this.predicted = [];
		this.recent = [];
		this.eraserAt = null;
		this.frameDrag = null;
		this.selectionDrag = null;
		this.loop = [];
		if (selectionDrag) {
			const { transform } = selectionDrag;
			if (transform) {
				this.replaceSelection((stroke) => transformStroke(stroke, transform));
			} else {
				const tapped = this.topmostAt(selectionDrag.start, this.selection);
				if (tapped && isText(tapped.tool)) this.editText(tapped, tapped);
			}
		} else if (loop.length > 0) {
			this.finishLoop(loop);
		} else if (frameDrag && this.scene.mode === 'infinite') {
			if (frameDrag.to !== frameDrag.from) this.commit({ ...this.scene, frame: frameDrag.to });
		} else if (this.erased.size > 0) {
			const strokes = this.scene.strokes.filter((stroke) => !this.erased.has(stroke));
			this.erased.clear();
			this.commit({ ...this.scene, strokes });
		} else if (samples.length > 0 && 'size' in brush) {
			const { tool } = brush;
			const [first] = samples;
			if (isText(tool) && first) {
				const tapped = this.topmostAt(first, this.scene.strokes.filter((stroke) => isText(stroke.tool)));
				this.editText(tapped, tapped ?? newText(this.scene, { ...brush, tool }, first));
				return;
			}
			const stroke = this.drawn(brush, samples);
			if (!stroke) return this.schedule();
			const next = addStroke(this.scene, stroke);
			if (kindOf(stroke.tool) === 'pen' && (next.mode === 'infinite' || sceneArea(next).height === sceneArea(this.scene).height)) {
				// Only the new stroke is painted; the wet layer clears in the frame that shows it.
				this.scene = next;
				const ctx = this.worldContext(this.dry);
				if (ctx) this.paint(ctx, stroke);
			}
			this.commit(next);
		}
		this.schedule();
	}

	/** By the tool that is chosen now, even if the pen went down with another one. */
	private drawn(brush: Omit<Stroke, 'samples'>, samples: readonly Sample[]): Stroke | null {
		return isShape(brush.tool) ? drawnShape(brush, samples, TAP_SLOP / this.camera.scale) : { ...brush, samples };
	}

	private commit(scene: Scene): void {
		this.show(scene);
		this.onChange(scene);
	}

	private setCamera(camera: Camera): void {
		this.camera = this.scene.mode === 'page' ? clampToPage(camera, this.scene, this.view) : camera;
		this.dryDirty = true;
		this.schedule();
	}

	private onWheel(event: WheelEvent): void {
		event.preventDefault();
		if (this.samples.length > 0 || this.loop.length > 0 || this.frameDrag || this.selectionDrag) return;
		// Browsers report a trackpad pinch as a wheel event with ctrlKey set.
		if (event.ctrlKey || event.metaKey) {
			const factor = Math.exp(-event.deltaY * 0.01);
			this.setCamera(zoomAt(this.camera, factor, this.eventPoint(event), this.minScale()));
		} else {
			this.setCamera(pan(this.camera, -event.deltaX, -event.deltaY));
		}
	}

	private resize(): void {
		const view = { width: this.container.clientWidth, height: this.container.clientHeight };
		if (view.width === 0 || view.height === 0) return;
		const from = this.view;
		this.view = view;
		if (from.width === 0) {
			this.camera = this.home();
		} else if (this.scene.mode === 'page') {
			this.camera = resizeCamera(this.camera, this.scene, from, view);
		} else {
			this.camera = pan(this.camera, (view.width - from.width) / 2, (view.height - from.height) / 2);
		}
		this.pixelRatio = Math.min(MAX_PIXEL_RATIO, this.window.devicePixelRatio);
		for (const canvas of [this.dry, this.wet]) {
			canvas.width = Math.round(view.width * this.pixelRatio);
			canvas.height = Math.round(view.height * this.pixelRatio);
		}
		// Resizing blanks the canvas, so repaint before the browser shows it.
		this.dryDirty = true;
		this.revealText();
		this.render();
	}

	private schedule(): void {
		if (this.frame === 0) this.frame = this.window.requestAnimationFrame(() => this.render());
	}

	private render(): void {
		this.window.cancelAnimationFrame(this.frame);
		this.frame = 0;
		if (this.dryDirty) {
			this.dryDirty = false;
			this.renderDry();
		}
		this.renderWet();
		this.renderBoxes();
	}

	private renderDry(): void {
		const ctx = this.clear(this.dry);
		if (!ctx) return;
		const view = this.visibleArea();
		const paper = this.scene.mode === 'page' ? sceneArea(this.scene) : view;
		ctx.fillStyle = this.darkPaperColor ?? PAPER;
		ctx.fillRect(paper.x, paper.y, paper.width, paper.height);

		let spacing = LINE_SPACING;
		while (spacing * this.camera.scale < MIN_RULE_GAP) spacing *= 2;
		const dotted = this.scene.background === 'dots';
		ctx.strokeStyle = this.isDark ? DARK_RULE_COLOR : RULE_COLOR;
		ctx.lineWidth = dotted ? 2 : 1;
		ctx.lineCap = dotted ? 'round' : 'butt';
		ctx.setLineDash(dotted ? [0, spacing] : []);
		ctx.stroke(new Path2D(backgroundPath(this.scene.background, paper, spacing)));

		const dragged = this.selectionDrag?.transform ? this.selected : null;
		const visible = this.scene.strokes.filter((stroke) => !this.erased.has(stroke) && !dragged?.has(stroke) && stroke !== this.textEdit?.original && intersects(boundsOf(stroke), toBounds(view)));
		for (const kinds of LAYERS) {
			for (const stroke of visible) if (kinds.includes(kindOf(stroke.tool))) this.paint(ctx, stroke);
		}
	}

	private renderWet(): void {
		const ctx = this.clear(this.wet);
		if (!ctx) return;
		const transform = this.selectionDrag?.transform;
		if (transform) {
			ctx.transform(transform.scale, 0, 0, transform.scale, transform.x, transform.y);
			for (const stroke of this.selected) this.paint(ctx, stroke);
			return;
		}
		if (this.loop.length > 0) {
			this.renderLoop(ctx);
			return;
		}
		if (this.samples.length === 0 || !('size' in this.brush)) return;
		const { tool, color, size } = this.brush;
		if (isText(tool)) return;
		if (isShape(tool)) {
			const shape = this.drawn(this.brush, this.samples);
			if (shape) this.paint(ctx, shape);
			return;
		}
		ctx.fillStyle = shownColor(kindOf(tool), color, this.isDark);
		ctx.globalAlpha = tool === 'highlighter' ? HIGHLIGHTER_OPACITY : 1;
		ctx.fill(new Path2D(strokePath(tool, [...this.samples, ...this.predicted], size)));
	}

	private renderLoop(ctx: CanvasRenderingContext2D): void {
		const { scale } = this.camera;
		const path = new Path2D(this.loop.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(''));
		const color = shownColor('pen', LOOP_COLOR, this.isDark);
		ctx.fillStyle = color;
		ctx.globalAlpha = 0.06;
		ctx.fill(path);
		ctx.globalAlpha = 1;
		ctx.strokeStyle = color;
		ctx.lineWidth = 1.5 / scale;
		ctx.setLineDash([6 / scale, 4 / scale]);
		ctx.stroke(path);
	}

	/** Elements, so that moving the frame or a selection does not redraw the ink. */
	private renderBoxes(): void {
		const frame = this.scene.mode === 'infinite' ? this.frameDrag?.to ?? sceneArea(this.scene) : null;
		this.placeBox(this.frameEl, frame);
		this.frameEl.classList.toggle('is-adjustable', this.framing);

		const area = this.selectionDrag?.area ?? selectionArea(this.selection);
		const { x, y, scale } = this.selectionDrag?.transform ?? { x: 0, y: 0, scale: 1 };
		const moved = area && { x: area.x * scale + x, y: area.y * scale + y, width: area.width * scale, height: area.height * scale };
		this.placeText();
		this.placeBox(this.selectionEl, moved && expand(moved, SELECTION_GAP / this.camera.scale));
	}

	private placeBox({ classList, style }: HTMLElement, area: Rect | null): void {
		classList.toggle('is-shown', area !== null);
		if (!area) return;
		const { x, y, scale } = this.camera;
		style.left = `${area.x * scale + x}px`;
		style.top = `${area.y * scale + y}px`;
		style.width = `${area.width * scale}px`;
		style.height = `${area.height * scale}px`;
	}

	private paint(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
		ctx.globalAlpha = stroke.tool === 'highlighter' ? HIGHLIGHTER_OPACITY : 1;
		if (isText(stroke.tool)) {
			paintText(ctx, stroke, this.textColor(stroke));
			return;
		}
		if (stroke.source) {
			this.paintImage(ctx, boxOf(stroke), stroke.source);
			return;
		}
		const color = shownColor(kindOf(stroke.tool), stroke.color, this.isDark);
		if (this.camera.scale >= FAR_SCALE && !isShape(stroke.tool)) {
			ctx.fillStyle = color;
			ctx.fill(this.outline(stroke));
			return;
		}
		const { path, width } = this.line(stroke);
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.setLineDash([]);
		ctx.stroke(path);
	}

	private textColor(item: Stroke): string {
		return shownColor(kindOf(item.tool), textColor(item), this.isDark);
	}

	private paintImage(ctx: CanvasRenderingContext2D, { x, y, width, height }: Rect, source: string): void {
		let image = this.images.get(source);
		if (!image) {
			image = this.container.ownerDocument.createElement('img');
			this.images.set(source, image);
			image.src = source;
			const repaint = () => {
				this.dryDirty = true;
				this.schedule();
			};
			// A damaged image stays grey.
			image.decode().then(repaint, () => {});
		}
		if (image.complete && image.naturalWidth > 0) {
			ctx.drawImage(image, x, y, width, height);
		} else {
			ctx.fillStyle = RULE_COLOR;
			ctx.fillRect(x, y, width, height);
		}
	}

	private line(stroke: Stroke): { path: Path2D; width: number } {
		let line = this.lines.get(stroke);
		if (!line) {
			const { tool, samples, size } = stroke;
			const { path, width } = tool === 'pen' || tool === 'highlighter' ? centreLine(tool, samples, size) : { path: shapePath(stroke), width: size };
			this.lines.set(stroke, line = { path: new Path2D(path), width });
		}
		return line;
	}

	private outline(stroke: Stroke): Path2D {
		let outline = this.outlines.get(stroke);
		if (!outline) this.outlines.set(stroke, outline = new Path2D(strokePath(stroke.tool === 'highlighter' ? 'highlighter' : 'pen', stroke.samples, stroke.size)));
		return outline;
	}

	private clear(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
		const ctx = canvas.getContext('2d');
		ctx?.setTransform(1, 0, 0, 1, 0, 0);
		ctx?.clearRect(0, 0, canvas.width, canvas.height);
		return this.worldContext(canvas);
	}

	private worldContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		const { x, y, scale } = this.camera;
		const ratio = this.pixelRatio;
		ctx.setTransform(scale * ratio, 0, 0, scale * ratio, x * ratio, y * ratio);
		ctx.globalAlpha = 1;
		return ctx;
	}
}

function expand({ x, y, width, height }: Rect, by: number): Rect {
	return { x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 };
}

function paintText(ctx: CanvasRenderingContext2D, item: Stroke, color: string): void {
	if (item.tool === 'note') {
		const { x, y, width, height } = boxOf(item);
		ctx.fillStyle = item.color;
		ctx.fillRect(x, y, width, height);
	}
	ctx.fillStyle = color;
	ctx.font = `${item.size}px ${FONT}`;
	for (const { text, x, y } of textLines(item)) ctx.fillText(text, x, y);
}
