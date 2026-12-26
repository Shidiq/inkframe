import type { Rect } from './geometry';
import { SHAPE_TOOLS, type ShapeTool, TEXT_TOOLS, type TextTool, isBox, isShape, isText, trace } from './shape';
import { type Bounds, type Sample, type StrokeTool, joinBounds, strokeBounds } from './stroke';

/** Pages are still written as version 1, which InkFrame 0.1 can read. */
const SCHEMA_VERSIONS = { page: 1, infinite: 2 };
const SHAPES_VERSION = 3;
const TEXT_VERSION = 4;
const IMAGE_VERSION = 5;
const TRANSPARENT_VERSION = 6;
/** Goes into the SVG text as it is. */
const SOURCE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/;
export const LINE_SPACING = 32;
export const BACKGROUNDS = ['plain', 'lines', 'grid', 'dots'] as const;
export type Background = (typeof BACKGROUNDS)[number];

export const PAGE_WIDTH = 768;
const FIRST_HEIGHT = LINE_SPACING * 16;
const GROW_MARGIN = LINE_SPACING * 3;
const GROW_BY = LINE_SPACING * 8;
const FRAME_MARGIN = LINE_SPACING;
const TOOLS = ['pen', 'highlighter', ...SHAPE_TOOLS, ...TEXT_TOOLS, 'image'] as const;

/** Ink, a shape between two points, or text or an image in a box. Strokes and scenes are never changed in place, so undo and rendering can compare references. */
export interface Stroke {
	readonly tool: StrokeTool | ShapeTool | TextTool | 'image';
	readonly color: string;
	/** Thickness, or the font size of text. */
	readonly size: number;
	readonly samples: readonly Sample[];
	/** Only for text. Joined, they are the text as it was typed. */
	readonly lines?: readonly string[];
	/** Only for an image: its data URI. */
	readonly source?: string;
}

interface SceneContent {
	readonly background: Background;
	/** Without paper, and with light ink where the theme is dark. */
	readonly transparent?: true;
	readonly strokes: readonly Stroke[];
}

export interface PageScene extends SceneContent {
	readonly mode: 'page';
	readonly width: number;
	readonly height: number;
}

export interface InfiniteScene extends SceneContent {
	readonly mode: 'infinite';
	/** The part shown in notes; null follows the ink. */
	readonly frame: Rect | null;
}

export type Scene = PageScene | InfiniteScene;

export type LoadResult<T> = { ok: true; scene: T } | { ok: false; reason: 'corrupt' | 'newer' };

export function newScene(): PageScene {
	return { mode: 'page', width: PAGE_WIDTH, height: FIRST_HEIGHT, background: 'plain', strokes: [] };
}

export function newInfiniteScene(): InfiniteScene {
	return { mode: 'infinite', frame: null, background: 'plain', strokes: [] };
}

const bounds = new WeakMap<Stroke, Bounds>();
const areas = new WeakMap<Scene, Rect>();

export function boundsOf(stroke: Stroke): Bounds {
	let known = bounds.get(stroke);
	if (!known) bounds.set(stroke, known = strokeBounds(trace(stroke), isBox(stroke.tool) ? 0 : stroke.size));
	return known;
}

/** The page or the frame: what a note shows of the drawing. */
export function sceneArea(scene: Scene): Rect {
	if (scene.mode === 'page') return { x: 0, y: 0, width: scene.width, height: scene.height };
	if (scene.frame) return scene.frame;
	let area = areas.get(scene);
	if (!area) areas.set(scene, area = inkArea(scene) ?? { x: 0, y: 0, width: PAGE_WIDTH, height: FIRST_HEIGHT });
	return area;
}

/** All ink plus a margin, or null when there is none. */
export function inkArea({ strokes }: Scene): Rect | null {
	if (strokes.length === 0) return null;
	const ink = joinBounds(strokes.map(boundsOf));
	const x = Math.floor(ink.minX - FRAME_MARGIN);
	const y = Math.floor(ink.minY - FRAME_MARGIN);
	return { x, y, width: Math.ceil(ink.maxX + FRAME_MARGIN) - x, height: Math.ceil(ink.maxY + FRAME_MARGIN) - y };
}

export function addStroke(scene: Scene, stroke: Stroke): Scene {
	return withStrokes(scene, [...scene.strokes, stroke], [stroke]);
}

/** The scene with other strokes; a page grows to hold the changed ones. */
export function withStrokes(scene: Scene, strokes: readonly Stroke[], changed: readonly Stroke[]): Scene {
	return scene.mode === 'page' ? { ...scene, height: pageHeight(scene.height, changed), strokes } : { ...scene, strokes };
}

function pageHeight(height: number, added: readonly Stroke[]): number {
	const bottom = lineBounds(added).maxY;
	return bottom > height - GROW_MARGIN ? Math.ceil((bottom + GROW_BY) / LINE_SPACING) * LINE_SPACING : height;
}

/** Bounds of the pen's path, without the thickness of the ink. */
export function lineBounds(strokes: readonly Stroke[]): Bounds {
	return joinBounds(strokes.map(({ samples }) => strokeBounds(samples, 0)));
}

export function toInfinite(scene: PageScene): InfiniteScene {
	const { background, transparent, strokes } = scene;
	return { mode: 'infinite', background, transparent, strokes, frame: sceneArea(scene) };
}

/** Whether the ink fits a page at its present size. */
export function fitsPage({ strokes }: InfiniteScene): boolean {
	const { minX, maxX } = lineBounds(strokes);
	return strokes.length === 0 || maxX - minX <= PAGE_WIDTH;
}

/** Moves the ink onto a page if it lies outside, and shrinks it if it is too wide. */
export function toPage({ background, transparent, strokes }: InfiniteScene): PageScene {
	const page = { ...newScene(), background, transparent };
	if (strokes.length === 0) return page;
	const ink = lineBounds(strokes);
	const scale = Math.min(1, PAGE_WIDTH / (ink.maxX - ink.minX));
	const left = Math.min(PAGE_WIDTH - ink.maxX * scale, Math.max(ink.minX * scale, 0) - ink.minX * scale);
	const top = ink.minY * scale;
	const down = top < 0 || top > FIRST_HEIGHT - GROW_MARGIN ? LINE_SPACING - top : 0;
	const round = (value: number, steps: number) => Math.round(value * steps) / steps;
	const moved = scale === 1 && left === 0 && down === 0 ? strokes : strokes.map((stroke) => ({
		...stroke,
		size: Math.max(0.1, round(stroke.size * scale, 100)),
		samples: stroke.samples.map(({ x, y, pressure }) => ({ x: round(x * scale + left, 10), y: round(y * scale + down, 10), pressure })),
	}));
	return { ...page, height: pageHeight(page.height, moved), strokes: moved };
}

/** Every image once. The file holds them next to the scene, which refers to them by number. */
export function sourcesOf({ strokes }: Scene): string[] {
	return [...new Set(strokes.flatMap(({ source }) => source ?? []))];
}

/** Samples are stored as whole-number differences, which compress far better than coordinates. */
export function serializeScene(scene: Scene): string {
	const sources = new Map(sourcesOf(scene).map((source, i) => [source, i]));
	const strokes = scene.strokes.map(({ tool, color, size, samples, lines, source }) => {
		let last = [0, 0, 0];
		const p = samples.flatMap((sample) => {
			const next = [Math.round(sample.x * 10), Math.round(sample.y * 10), Math.round(sample.pressure * 100)];
			const delta = next.map((value, i) => value - (last[i] ?? 0));
			last = next;
			return delta;
		});
		return { t: tool, c: color, s: size, p, l: lines, i: source && sources.get(source) };
	});
	const has = (test: (tool: Stroke['tool']) => boolean) => scene.strokes.some(({ tool }) => test(tool));
	const schemaVersion = scene.transparent ? TRANSPARENT_VERSION : has((tool) => tool === 'image') ? IMAGE_VERSION : has(isText) ? TEXT_VERSION : has(isShape) ? SHAPES_VERSION : SCHEMA_VERSIONS[scene.mode];
	return JSON.stringify({ schemaVersion, ...scene, strokes });
}

export function parseScene(data: unknown, sources: readonly string[] = []): LoadResult<Scene> {
	const corrupt = { ok: false, reason: 'corrupt' } as const;
	if (!isRecord(data) || typeof data.schemaVersion !== 'number') return corrupt;
	if (data.schemaVersion > TRANSPARENT_VERSION) return { ok: false, reason: 'newer' };

	const { mode, width, height, frame, background, transparent, strokes } = data;
	const known = BACKGROUNDS.find((name) => name === background);
	if (!known || !Array.isArray(strokes)) return corrupt;

	const parsed = strokes.map((stroke) => parseStroke(stroke, sources));
	const valid = parsed.filter((stroke) => stroke !== null);
	if (valid.length !== parsed.length) return corrupt;
	const content = { background: known, strokes: valid, ...(transparent === true && { transparent: true as const }) };
	if (mode === 'page' && isPositive(width) && isPositive(height)) return { ok: true, scene: { mode, width, height, ...content } };
	if (mode === 'infinite' && (frame === null || isRect(frame))) return { ok: true, scene: { mode, frame, ...content } };
	return corrupt;
}

function parseStroke(data: unknown, sources: readonly string[]): Stroke | null {
	if (!isRecord(data)) return null;
	const { t, c: color, s: size, p, l: lines, i: index } = data;
	const tool = TOOLS.find((name) => name === t);
	if (!tool) return null;
	// The colour goes into the SVG text as it is.
	if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) || !isPositive(size)) return null;
	if (!Array.isArray(p) || p.length === 0 || p.length % 3 !== 0 || ((isShape(tool) || isBox(tool)) && p.length !== 6)) return null;

	const samples: Sample[] = [];
	let [x, y, pressure] = [0, 0, 0];
	for (let i = 0; i < p.length; i += 3) {
		const [dx, dy, dp] = p.slice(i, i + 3) as unknown[];
		if (!Number.isInteger(dx) || !Number.isInteger(dy) || !Number.isInteger(dp)) return null;
		x += dx as number;
		y += dy as number;
		pressure += dp as number;
		samples.push({ x: x / 10, y: y / 10, pressure: pressure / 100 });
	}
	if (tool === 'image') {
		const source = typeof index === 'number' ? sources[index] : undefined;
		return source && SOURCE.test(source) ? { tool, color, size, samples, source } : null;
	}
	if (!isText(tool)) return { tool, color, size, samples };
	return isLines(lines) ? { tool, color, size, samples, lines } : null;
}

function isLines(value: unknown): value is string[] {
	return Array.isArray(value) && value.length > 0 && value.every((line) => typeof line === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function isRect(value: unknown): value is Rect {
	return isRecord(value) && Number.isFinite(value.x) && Number.isFinite(value.y) && isPositive(value.width) && isPositive(value.height);
}

function isPositive(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
