import type { Camera } from './camera';
import type { Size } from './geometry';

export function fitScale(page: Size, view: Size): number {
	return view.width / page.width;
}

/** Keeps the page edge to edge, with half a view of room below it to write into. */
export function clampToPage(camera: Camera, page: Size, view: Size): Camera {
	const scale = Math.max(camera.scale, fitScale(page, view));
	const clamp = (value: number, min: number) => Math.min(0, Math.max(Math.min(0, min), value));
	return {
		x: clamp(camera.x, view.width - page.width * scale),
		y: clamp(camera.y, view.height / 2 - page.height * scale),
		scale,
	};
}

export function resizeCamera(camera: Camera, page: Size, from: Size, to: Size): Camera {
	if (camera.scale > fitScale(page, from)) return clampToPage(camera, page, to);
	const scale = fitScale(page, to);
	return clampToPage({ x: 0, y: (camera.y * scale) / camera.scale, scale }, page, to);
}
