import { type App, Notice, Platform, type TFile } from 'obsidian';
import { INK_SUFFIX } from './core/embed-link';
import { decodeInkSvg, encodeInkSvg } from './core/ink-svg';
import { svgToPng } from './core/png';
import { shareFile } from './core/share';
import { freePath } from './new-file';
import { STRINGS } from './strings';

const DOWNLOAD_MS = 60_000;

/** Saves the page or the frame where the user chooses, on white paper because a PNG cannot follow the theme. */
export async function exportPng(app: App, file: TFile, doc: Document): Promise<void> {
	const result = await decodeInkSvg(await app.vault.read(file));
	if (!result.ok) throw new Error(`Drawing is ${result.reason}`);
	const data = await svgToPng(await encodeInkSvg({ ...result.scene, transparent: undefined }), doc);
	const png = new File([data], `${file.name.slice(0, -INK_SUFFIX.length)}.png`, { type: 'image/png' });
	if (Platform.isDesktopApp) {
		download(png, doc);
	} else if (navigator.canShare?.({ files: [png] })) {
		if (!await shareFile(png)) askForTap(png);
	} else {
		// Android has no share sheet for web views.
		const { path } = await app.vault.createBinary(freePath(app, file.path.slice(0, -INK_SUFFIX.length), '.png'), data);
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
