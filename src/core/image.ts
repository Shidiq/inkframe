import type { Rect, Size } from './geometry';
import type { Scene, Stroke } from './scene';

/** Longest side of a stored image, in pixels. */
export const MAX_SIDE = 1600;
/** How much of the view a new image may fill. */
const FILL = 0.7;
const JPEG_QUALITY = 0.9;
/** Beyond this size, an image lies on white paper instead of being transparent. */
const MAX_TRANSPARENT_BYTES = 2_000_000;

export interface Picture extends Size {
	/** A data URI. */
	source: string;
}

export function fitWithin({ width, height }: Size, side: number): Size {
	const scale = Math.min(1, side / Math.max(width, height));
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function chooseEncoding({ png, jpeg, transparent }: { png: number; jpeg: number; transparent: boolean }): 'png' | 'jpeg' {
	return png <= (transparent ? Math.max(jpeg, MAX_TRANSPARENT_BYTES) : jpeg) ? 'png' : 'jpeg';
}

/**
 * Reads any image the browser knows and makes it small enough to keep in a drawing. Always encodes
 * anew, which also leaves out where and when a photo was taken.
 */
export async function readPicture(blob: Blob, doc: Document): Promise<Picture> {
	const url = URL.createObjectURL(blob);
	try {
		const image = doc.createElement('img');
		image.src = url;
		await image.decode();
		const natural = { width: image.naturalWidth, height: image.naturalHeight };
		if (natural.width === 0 || natural.height === 0) throw new Error('Image without a size');
		// A vector image is sharp at any size.
		const enlarge = blob.type === 'image/svg+xml' ? MAX_SIDE / Math.max(natural.width, natural.height) : 1;
		const size = fitWithin({ width: natural.width * enlarge, height: natural.height * enlarge }, MAX_SIDE);

		const canvas = doc.createElement('canvas');
		canvas.width = size.width;
		canvas.height = size.height;
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		if (!ctx) throw new Error('No canvas');
		ctx.drawImage(image, 0, 0, size.width, size.height);
		const transparent = hasTransparency(ctx.getImageData(0, 0, size.width, size.height).data);
		const png = canvas.toDataURL('image/png');
		ctx.globalCompositeOperation = 'destination-over';
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, size.width, size.height);
		const jpeg = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
		const source = chooseEncoding({ png: png.length, jpeg: jpeg.length, transparent }) === 'png' ? png : jpeg;
		return { source, ...fitWithin(natural, MAX_SIDE) };
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** A plain loop, because calling a function for each of ten million bytes takes far longer. */
function hasTransparency(pixels: Uint8ClampedArray): boolean {
	for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 255) return true;
	return false;
}

/** The image in the middle of what is in view. */
export function placeImage(scene: Scene, source: string, { width, height }: Size, view: Rect): Stroke {
	const room = scene.mode === 'page' ? Math.min(view.width, scene.width) : view.width;
	const scale = Math.min(1, (room * FILL) / width, (view.height * FILL) / height);
	const tenth = (value: number) => Math.round(value * 10) / 10;
	const [w, h] = [tenth(width * scale), tenth(height * scale)];
	let x = tenth(view.x + (view.width - w) / 2);
	let y = tenth(view.y + (view.height - h) / 2);
	if (scene.mode === 'page') {
		x = Math.max(0, Math.min(x, scene.width - w));
		y = Math.max(0, y);
	}
	const samples = [{ x, y, pressure: 0 }, { x: tenth(x + w), y: tenth(y + h), pressure: 0 }];
	return { tool: 'image', color: '#000000', size: 1, samples, source };
}
