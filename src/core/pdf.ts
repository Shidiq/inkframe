import type { Rect, Size } from './geometry';
import { HIGHLIGHTER_OPACITY, RULE_COLOR, backgroundPath, inkPath, transform } from './ink-svg';
import { pngSize } from './png';
import { LINE_SPACING, type Scene, type Stroke, boundsOf } from './scene';
import { LAYERS, isShape, isText, kindOf, shapePath } from './shape';
import { sheetsOf } from './sheets';
import { PATH_UNIT, intersects, toBounds } from './stroke';
import { FONT, boxOf, textColor, textLines } from './text';

/** Characters of the built-in fonts that are not at their Unicode place, from 0x80. */
const WIN_ANSI = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
/** Control points of a cubic curve for a quarter of an ellipse. */
const QUARTER = 0.5523;

type Bytes = Uint8Array<ArrayBuffer>;

const encode = (text: string): Bytes => new TextEncoder().encode(text);

class PdfFile {
	private readonly objects: Bytes[] = [];

	/** Returns the number of the object. */
	add(body: string): number {
		return this.objects.push(encode(body));
	}

	addStream(entries: string, data: Uint8Array): number {
		return this.objects.push(join([encode(`<<${entries}/Length ${data.length}>>stream\n`), data, encode('\nendstream')]));
	}

	async addCompressed(entries: string, data: Bytes): Promise<number> {
		return this.addStream(`${entries}/Filter/FlateDecode`, await transform(data, new CompressionStream('deflate')));
	}

	build(catalog: number): Bytes {
		// Bytes above 127 tell other programs that the file is not text.
		const parts = [encode('%PDF-1.4\n%âãÏÓ\n')];
		let at = parts[0]?.length ?? 0;
		let table = '';
		this.objects.forEach((object, i) => {
			table += `${String(at).padStart(10, '0')} 00000 n \n`;
			const part = join([encode(`${i + 1} 0 obj\n`), object, encode('\nendobj\n')]);
			at += part.length;
			parts.push(part);
		});
		const count = this.objects.length + 1;
		parts.push(encode(`xref\n0 ${count}\n0000000000 65535 f \n${table}trailer\n<</Size ${count}/Root ${catalog} 0 R>>\nstartxref\n${at}\n%%EOF\n`));
		return join(parts);
	}
}

/** The page or the frame as a PDF on white paper. Ink stays a drawing, sharp at any size, and text stays text. */
export async function encodePdf(scene: Scene, doc: Document): Promise<Bytes> {
	const { size, scale, areas } = sheetsOf(scene);
	const file = new PdfFile();
	const images = await addImages(file, scene.strokes.filter((stroke) => areas.some((area) => isIn(stroke, area))), doc);
	const font = file.add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
	const xObjects = [...new Set(images.values())].map((id) => `/I${id} ${id} 0 R`).join('');
	const resources = file.add(`<</Font<</F ${font} 0 R>>/ExtGState<</H<</ca ${HIGHLIGHTER_OPACITY}>>>>/XObject<<${xObjects}>>>>`);
	const contents: number[] = [];
	for (const area of areas) contents.push(await file.addCompressed('', encode(sheetContent(scene, area, size, scale, images))));
	const parent = resources + contents.length * 2 + 1;
	const pages = contents.map((content) =>
		file.add(`<</Type/Page/Parent ${parent} 0 R/MediaBox[0 0 ${number(size.width)} ${number(size.height)}]/Resources ${resources} 0 R/Contents ${content} 0 R>>`));
	file.add(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((page) => `${page} 0 R`).join(' ')}]>>`);
	return file.build(file.add(`<</Type/Catalog/Pages ${parent} 0 R>>`));
}

const isIn = (stroke: Stroke, area: Rect) => intersects(boundsOf(stroke), toBounds(area));

function sheetContent(scene: Scene, area: Rect, size: Size, scale: number, images: ReadonlyMap<Stroke, number>): string {
	const { x, y, width, height } = area;
	const visible = scene.strokes.filter((stroke) => isIn(stroke, area));
	const dots = scene.background === 'dots' ? `2 w 1 J [0 ${LINE_SPACING}] 0 d ` : '';
	const rules = pdfPath(backgroundPath(scene.background, area));
	// From here on, y points down and the units are those of the drawing.
	const place = [scale, 0, 0, -scale, -x * scale, size.height + y * scale].map((value) => value.toFixed(5)).join(' ');
	const layers = LAYERS.map((kinds) => {
		const body = visible.filter(({ tool }) => kinds.includes(kindOf(tool))).map((stroke) => strokeContent(stroke, images.get(stroke))).join('');
		return kinds.includes('highlighter') ? `q /H gs\n${body}Q\n` : body;
	});
	return `1 g 0 0 ${number(size.width)} ${number(size.height)} re f\n${place} cm ${x} ${y} ${width} ${height} re W n\n`
		+ `${rules && `q ${dots}${rgb(RULE_COLOR)} RG ${rules}S Q\n`}${layers.join('')}`;
}

function strokeContent(stroke: Stroke, image: number | undefined): string {
	const { tool, color, size } = stroke;
	const scaled = (content: string) => `q ${PATH_UNIT} 0 0 ${PATH_UNIT} 0 0 cm ${content} Q\n`;
	const paper = tool === 'note' ? scaled(`${rgb(color)} rg ${pdfPath(`${shapePath(stroke, PATH_UNIT)}Z`)}f`) : '';
	if (image !== undefined) {
		const { x, y, width, height } = boxOf(stroke);
		return `${paper}q ${[width, 0, 0, -height, x, y + height].map(number).join(' ')} cm /I${image} Do Q\n`;
	}
	if (isShape(tool)) return scaled(`${rgb(color)} RG 1 J 1 j ${number(size / PATH_UNIT)} w ${pdfPath(shapePath(stroke, PATH_UNIT))}S`);
	if (isText(tool)) {
		const lines = textLines(stroke).map(({ text, x, y }) => `1 0 0 -1 ${number(x)} ${number(y)} Tm <${winAnsi(text) ?? ''}> Tj\n`).join('');
		return `${paper}BT ${rgb(textColor(stroke))} rg /F ${size} Tf\n${lines}ET\n`;
	}
	return tool === 'image' ? '' : scaled(`${rgb(color)} rg ${pdfPath(inkPath(tool, stroke))}f`);
}

/** The objects of all images, and of texts with characters that the built-in font does not have. */
async function addImages(file: PdfFile, strokes: readonly Stroke[], doc: Document): Promise<Map<Stroke, number>> {
	const bySource = new Map<string, number>();
	const images = new Map<Stroke, number>();
	for (const stroke of strokes) {
		const { source } = stroke;
		if (source) {
			const id = bySource.get(source) ?? await addPicture(file, source, doc);
			bySource.set(source, id);
			images.set(stroke, id);
		} else if (isText(stroke.tool) && textLines(stroke).some(({ text }) => winAnsi(text) === null)) {
			images.set(stroke, await addTextPicture(file, stroke, doc));
		}
	}
	return images;
}

async function addPicture(file: PdfFile, source: string, doc: Document): Promise<number> {
	const image = doc.createElement('img');
	image.src = source;
	await image.decode();
	const size = { width: image.naturalWidth, height: image.naturalHeight };
	if (source.startsWith('data:image/jpeg')) {
		const data = Uint8Array.from(atob(source.slice(source.indexOf(',') + 1)), (char) => char.charCodeAt(0));
		return file.addStream(`${imageEntries(size, 'RGB')}/Filter/DCTDecode`, data);
	}
	return addPixels(file, size, doc, (ctx) => ctx.drawImage(image, 0, 0));
}

function addTextPicture(file: PdfFile, stroke: Stroke, doc: Document): Promise<number> {
	const box = boxOf(stroke);
	const size = pngSize(box);
	return addPixels(file, size, doc, (ctx) => {
		ctx.scale(size.width / box.width, size.height / box.height);
		ctx.font = `${stroke.size}px ${FONT}`;
		ctx.fillStyle = textColor(stroke);
		for (const { text, x, y } of textLines(stroke)) ctx.fillText(text, x - box.x, y - box.y);
	});
}

async function addPixels(file: PdfFile, size: Size, doc: Document, draw: (ctx: CanvasRenderingContext2D) => void): Promise<number> {
	const canvas = doc.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('No canvas');
	draw(ctx);
	const { data } = ctx.getImageData(0, 0, size.width, size.height);
	// iOS keeps the memory of a canvas for a while unless it is made small.
	canvas.width = canvas.height = 0;
	const colors = new Uint8Array(size.width * size.height * 3);
	const alpha = new Uint8Array(size.width * size.height);
	for (let i = 0; i < alpha.length; i++) {
		colors[i * 3] = data[i * 4] ?? 0;
		colors[i * 3 + 1] = data[i * 4 + 1] ?? 0;
		colors[i * 3 + 2] = data[i * 4 + 2] ?? 0;
		alpha[i] = data[i * 4 + 3] ?? 0;
	}
	const mask = await file.addCompressed(imageEntries(size, 'Gray'), alpha);
	return file.addCompressed(`${imageEntries(size, 'RGB')}/SMask ${mask} 0 R`, colors);
}

function imageEntries({ width, height }: Size, colors: 'RGB' | 'Gray'): string {
	return `/Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/Device${colors}/BitsPerComponent 8`;
}

/** Text for the built-in font in hexadecimal, or null when it lacks a character. */
export function winAnsi(text: string): string | null {
	let hex = '';
	for (const char of text) {
		const code = char.charCodeAt(0);
		const special = WIN_ANSI.indexOf(char);
		if (special >= 0) hex += (0x80 + special).toString(16);
		else if (char.length === 1 && ((code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff))) hex += code.toString(16);
		else return null;
	}
	return hex;
}

/** SVG path data in PDF operators, for the commands this plugin writes. Its arcs are halves of ellipses. */
export function pdfPath(path: string): string {
	const tokens = path.match(/[a-z]|-?[\d.]+/gi) ?? [];
	let result = '';
	let command = '';
	let i = 0;
	let [x, y] = [0, 0];
	/** The last control point of a quadratic curve. */
	let [cx, cy] = [0, 0];
	const next = () => Number(tokens[i++]);
	const curve = (...points: number[]) => {
		result += `${points.map(number).join(' ')} c\n`;
		[x, y] = points.slice(-2) as [number, number];
	};
	const quadratic = (toX: number, toY: number) =>
		curve(x + (cx - x) * 2 / 3, y + (cy - y) * 2 / 3, toX + (cx - toX) * 2 / 3, toY + (cy - toY) * 2 / 3, toX, toY);
	while (i < tokens.length) {
		if (/[a-z]/i.test(tokens[i] ?? '')) command = tokens[i++] ?? '';
		if (command === 'Z' || command === 'z') {
			result += 'h\n';
		} else if (command === 'q') {
			[cx, cy] = [x + next(), y + next()];
			quadratic(x + next(), y + next());
		} else if (command === 't') {
			[cx, cy] = [2 * x - cx, 2 * y - cy];
			quadratic(x + next(), y + next());
		} else if (command === 'a') {
			const half = next();
			const [height] = [next(), next(), next(), next()];
			const across = Math.sign(next()) * half;
			next();
			const down = Math.sign(across) * height;
			const [left, top] = [x, y];
			curve(left, top + down * QUARTER, left + across * (1 - QUARTER), top + down, left + across, top + down);
			curve(left + across * (1 + QUARTER), top + down, left + across * 2, top + down * QUARTER, left + across * 2, top);
		} else if ('MLHV'.includes(command)) {
			if (command !== 'V') x = next();
			if (command !== 'H') y = next();
			result += `${number(x)} ${number(y)} ${command === 'M' ? 'm' : 'l'}\n`;
		} else {
			throw new Error(`Path command ${command}`);
		}
	}
	return result;
}

function rgb(color: string): string {
	return [1, 3, 5].map((at) => number(parseInt(color.slice(at, at + 2), 16) / 255)).join(' ');
}

function number(value: number): string {
	return String(Math.round(value * 100) / 100);
}

function join(parts: readonly Uint8Array[]): Bytes {
	const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
	let at = 0;
	for (const part of parts) {
		all.set(part, at);
		at += part.length;
	}
	return all;
}
