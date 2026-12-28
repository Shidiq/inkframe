import { DARK_RULE_COLOR, shownColor } from './dark';
import type { Rect } from './geometry';
import { type Background, type LoadResult, type Scene, type Stroke, LINE_SPACING, boundsOf, parseScene, sceneArea, serializeScene, sourcesOf } from './scene';
import { LAYERS, isShape, isText, kindOf, shapePath } from './shape';
import { PATH_UNIT, type StrokeTool, compactPath, intersects, toBounds } from './stroke';
import { FONT, boxOf, textColor, textLines } from './text';

export const PAPER = '#ffffff';
export const RULE_COLOR = '#d4d4d4';
export const HIGHLIGHTER_OPACITY = 0.4;

const METADATA_ID = 'inkframe';
const IMAGE_ID = 'inkframe-image-';
const SLICE_MS = 4;

/** Strokes never change, so each outline is computed once instead of on every autosave. */
const paths = new WeakMap<Stroke, string>();

/** Rules inside an area, at multiples of the spacing so they stay put when the area changes. */
export function backgroundPath(background: Background, area: Rect, spacing = LINE_SPACING): string {
	const { minX, minY, maxX, maxY } = toBounds(area);
	const before = (value: number) => Math.floor(value / spacing) * spacing;
	let path = '';
	if (background !== 'plain') {
		// Dots are dashes, which are counted from the start of each line.
		for (let y = before(minY) + spacing; y < maxY; y += spacing) path += `M${before(minX)} ${y}H${maxX}`;
	}
	if (background === 'grid') {
		for (let x = before(minX) + spacing; x < maxX; x += spacing) path += `M${x} ${before(minY)}V${maxY}`;
	}
	return path;
}

export async function encodeInkSvg(scene: Scene): Promise<string> {
	const area = sceneArea(scene);
	const { x, y, width, height } = area;
	const visible = scene.strokes.filter((stroke) => intersects(boundsOf(stroke), toBounds(area)));
	const path = backgroundPath(scene.background, area);
	const dots = scene.background === 'dots' ? ` stroke-width="2" stroke-linecap="round" stroke-dasharray="0 ${LINE_SPACING}"` : '';
	const sources = sourcesOf(scene);
	const images = sources.map((source, i) => `<image id="${IMAGE_ID}${i}" width="1" height="1" preserveAspectRatio="none" href="${source}"/>`).join('');
	const groups = LAYERS.map((kinds) => {
		const body = visible.filter(({ tool }) => kinds.includes(kindOf(tool))).map((stroke) => strokeElement(stroke, sources)).join('');
		const opacity = kinds.includes('highlighter') ? ` fill-opacity="${HIGHLIGHTER_OPACITY}"` : '';
		const ink = scene.transparent && kinds.includes('pen') ? ' class="ink"' : '';
		return body && `<g${ink} transform="scale(${PATH_UNIT})"${opacity}>${body}</g>\n`;
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">
<metadata id="${METADATA_ID}">${await compress(serializeScene(scene))}</metadata>
${images && `<defs>${images}</defs>\n`}${scene.transparent ? themeStyle(visible) : `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${PAPER}"/>`}
${path && `<path${scene.transparent ? ' class="rule"' : ''} d="${path}" stroke="${RULE_COLOR}"${dots}/>\n`}${groups.join('')}</svg>
`;
}

/**
 * Dark colours for the ink. The address decides, with #dark or #light at its end; without the plugin
 * that adds these it is the browser, which on iPad knows the theme of the system but not Obsidian's.
 */
function themeStyle(strokes: readonly Stroke[]): string {
	const inks = [...new Set(strokes.filter(({ tool }) => ['pen', 'text'].includes(kindOf(tool))).map(({ color }) => color))];
	const colors = (dark: boolean) => `{--rule:${dark ? DARK_RULE_COLOR : RULE_COLOR};${inks.map((color, i) => `--ink${i}:${shownColor('pen', color, dark)}`).join(';')}}`;
	const uses = inks.map((color, i) => `.ink [fill="${color}"]{fill:var(--ink${i})}.ink [stroke="${color}"]{stroke:var(--ink${i})}`).join('');
	return `<style>.ink,.rule${colors(false)}@media (prefers-color-scheme:dark){.ink,.rule${colors(true)}}`
		+ `#light:target~*${colors(false)}#dark:target~*${colors(true)}.rule{stroke:var(--rule)}${uses}</style><g id="light"/><g id="dark"/>`;
}

export async function decodeInkSvg(text: string): Promise<LoadResult<Scene>> {
	try {
		const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
		const data = doc.querySelector(`metadata[id="${METADATA_ID}"]`)?.textContent;
		if (!data || doc.querySelector('parsererror')) return { ok: false, reason: 'corrupt' };
		const sources = [...doc.querySelectorAll(`defs > image[id^="${IMAGE_ID}"]`)].map((image) => image.getAttribute('href') ?? '');
		return parseScene(JSON.parse(await decompress(data.trim())), sources);
	} catch {
		return { ok: false, reason: 'corrupt' };
	}
}

function strokeElement(stroke: Stroke, sources: readonly string[]): string {
	const { tool, color, size } = stroke;
	if (isShape(tool)) {
		const width = Math.round(size / PATH_UNIT);
		return `<path fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${shapePath(stroke, PATH_UNIT)}"/>`;
	}
	if (tool === 'image') return imageElement(stroke, sources);
	if (isText(tool)) return textElement(stroke);
	return `<path fill="${color}" d="${inkPath(tool, stroke)}"/>`;
}

export function inkPath(tool: StrokeTool, stroke: Stroke): string {
	let path = paths.get(stroke);
	if (path === undefined) paths.set(stroke, path = compactPath(tool, stroke.samples, stroke.size));
	return path;
}

/** Computes the outlines ahead of the first save, in slices too short to hold up the pen. */
export async function prepareInkSvg({ strokes }: Scene): Promise<void> {
	let start = performance.now();
	for (const stroke of strokes) {
		if (stroke.tool === 'pen' || stroke.tool === 'highlighter') inkPath(stroke.tool, stroke);
		if (performance.now() - start < SLICE_MS) continue;
		await new Promise((resolve) => window.setTimeout(resolve));
		start = performance.now();
	}
}

function imageElement(stroke: Stroke, sources: readonly string[]): string {
	const { x, y, width, height } = boxOf(stroke);
	const [w, h, left, top] = [width, height, x, y].map((value) => Math.round(value / PATH_UNIT));
	return `<use href="#${IMAGE_ID}${sources.indexOf(stroke.source ?? '')}" transform="matrix(${w} 0 0 ${h} ${left} ${top})"/>`;
}

function textElement(stroke: Stroke): string {
	const units = (value: number) => Math.round(value / PATH_UNIT);
	const lines = textLines(stroke).map(({ text, x, y }) => `<tspan x="${units(x)}" y="${units(y)}">${escapeText(text)}</tspan>`).join('');
	const text = `<text xml:space="preserve" font-family="${FONT}" font-size="${units(stroke.size)}" fill="${textColor(stroke)}">${lines}</text>`;
	return (stroke.tool === 'note' ? `<path fill="${stroke.color}" d="${shapePath(stroke, PATH_UNIT)}Z"/>` : '') + (lines && text);
}

function escapeText(text: string): string {
	return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function compress(text: string): Promise<string> {
	const bytes = await transform(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
	let binary = '';
	// In chunks, because each byte becomes a function argument.
	for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
	return btoa(binary);
}

async function decompress(base64: string): Promise<string> {
	const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
	return new TextDecoder().decode(await transform(bytes, new DecompressionStream('deflate-raw')));
}

export async function transform(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
	const writer = stream.writable.getWriter();
	// Damaged input rejects here as well as in the reader, which is the one that reports it.
	writer.write(bytes).catch(() => {});
	writer.close().catch(() => {});
	return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}
