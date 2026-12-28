import { type App, Notice, Platform, type TFile } from 'obsidian';
import { INK_SUFFIX } from './core/embed-link';
import { decodeInkSvg, encodeInkSvg } from './core/ink-svg';
import { encodePdf } from './core/pdf';
import { svgToPng } from './core/png';
import { shareFile } from './core/share';
import { freePath } from './new-file';
import { STRINGS } from './strings';

const DOWNLOAD_MS = 60_000;

export type ExportFormat = 'png' | 'pdf';

/** In the order of the menus. */
export const EXPORTS: readonly [ExportFormat, { title: string; icon: string }][] = [
	['png', { title: STRINGS.exportPng, icon: 'image-down' }],
	['pdf', { title: STRINGS.exportPdf, icon: 'file-down' }],
];

/** Saves the page or the frame where the user chooses, on white paper because these files cannot follow the theme. */
export async function exportDrawing(app: App, source: TFile, format: ExportFormat, doc: Document): Promise<void> {
	const result = await decodeInkSvg(await app.vault.read(source));
	if (!result.ok) throw new Error(`Drawing is ${result.reason}`);
	const scene = { ...result.scene, transparent: undefined };
	const file = format === 'png'
		? new File([await svgToPng(await encodeInkSvg(scene), doc)], `${source.name.slice(0, -INK_SUFFIX.length)}.png`, { type: 'image/png' })
		: new File([await encodePdf(scene, doc)], `${source.name.slice(0, -INK_SUFFIX.length)}.pdf`, { type: 'application/pdf' });
	if (Platform.isDesktopApp) {
		download(file, doc);
	} else if (navigator.canShare?.({ files: [file] })) {
		if (!await shareFile(file)) askForTap(file);
	} else {
		// Android has no share sheet for web views.
		const path = freePath(app, source.path.slice(0, -INK_SUFFIX.length), `.${format}`);
		await app.vault.createBinary(path, await file.arrayBuffer());
		new Notice(STRINGS.exported(path));
	}
}

/** Obsidian on a computer asks where to save every download. */
function download(file: File, doc: Document): void {
	const link = doc.createElement('a');
	link.href = URL.createObjectURL(file);
	link.download = file.name;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_MS);
}

function askForTap(file: File): void {
	new Notice(STRINGS.tapToShare, 0).messageEl.addEventListener('click', () => {
		shareFile(file).then((shared) => {
			if (!shared) throw new Error('Share not allowed');
		}).catch((error: unknown) => {
			console.error('InkFrame', error);
			new Notice(STRINGS.exportFailed);
		});
	});
}
