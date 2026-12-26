import type { Size } from './geometry';

const SCALE = 2;
/** iOS leaves a larger canvas blank. */
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 16_384;

export function pngSize({ width, height }: Size): Size {
	const scale = Math.min(SCALE, Math.sqrt(MAX_PIXELS / (width * height)), MAX_SIDE / Math.max(width, height));
	return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

export async function svgToPng(svg: string, doc: Document): Promise<ArrayBuffer> {
	const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
	const canvas = doc.createElement('canvas');
	try {
		const image = doc.createElement('img');
		image.src = url;
		await image.decode();
		const { width, height } = pngSize({ width: image.naturalWidth, height: image.naturalHeight });
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('No canvas');
		ctx.drawImage(image, 0, 0, width, height);
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) throw new Error('No PNG');
		return await blob.arrayBuffer();
	} finally {
		URL.revokeObjectURL(url);
		// iOS keeps the memory of a canvas for a while unless it is made small.
		canvas.width = canvas.height = 0;
	}
}
