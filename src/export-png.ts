import type { App, TFile } from 'obsidian';
import { INK_SUFFIX } from './core/embed-link';
import { decodeInkSvg, encodeInkSvg } from './core/ink-svg';
import { svgToPng } from './core/png';
import { freePath } from './new-file';

/** Saves the page or the frame next to the drawing, on white paper because a PNG cannot follow the theme. */
export async function exportPng(app: App, file: TFile, doc: Document): Promise<TFile> {
	const result = await decodeInkSvg(await app.vault.read(file));
	if (!result.ok) throw new Error(`Drawing is ${result.reason}`);
	const png = await svgToPng(await encodeInkSvg({ ...result.scene, transparent: undefined }), doc);
	const path = freePath(app, file.path.slice(0, -INK_SUFFIX.length), '.png');
	return app.vault.createBinary(path, png);
}
