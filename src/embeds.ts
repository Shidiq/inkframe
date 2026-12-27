import { type App, FileView, type Plugin, TFile, getLinkpath } from 'obsidian';
import { EmbedImages, fileUrl, setTheme, versionedUrl } from './core/embed-images';
import { isInkPath } from './core/embed-link';
import { isDarkTheme } from './theme';

const DOUBLE_TAP_MS = 350;

/**
 * Obsidian renders the embeds; this only listens. The Edit button is a CSS pseudo-element (see
 * styles.css), so it survives Live Preview rebuilding its widgets.
 */
export function registerEmbedGestures(plugin: Plugin, open: (file: TFile) => void): void {
	const { app } = plugin;
	let pending: { embed: Element; timer: number } | null = null;
	let replaying = false;

	const drawingAt = (event: MouseEvent) => {
		const target = event.target as Element | null;
		const embed = target?.closest?.('.internal-embed[src]');
		if (!embed || target?.closest('.embed-actions')) return null;
		const file = resolveEmbed(app, embed);
		return file && { embed, file };
	};
	const claim = (event: MouseEvent) => {
		event.preventDefault();
		event.stopImmediatePropagation();
	};

	const onClick = (event: MouseEvent) => {
		if (replaying) return;
		const drawing = drawingAt(event);
		if (!drawing) return;
		claim(event);
		const { embed, file } = drawing;
		const isSecondTap = pending?.embed === embed;
		if (pending) window.clearTimeout(pending.timer);
		pending = null;
		if (isSecondTap || isOnEditButton(embed, event)) {
			open(file);
			return;
		}
		// A single tap still does what Obsidian does with images, once no second tap follows.
		const target = event.target as HTMLElement;
		const timer = window.setTimeout(() => {
			pending = null;
			replaying = true;
			target.click();
			replaying = false;
		}, DOUBLE_TAP_MS);
		pending = { embed, timer };
	};
	const onDoubleClick = (event: MouseEvent) => {
		if (drawingAt(event)) claim(event);
	};

	eachDocument(plugin, (doc) => {
		plugin.registerDomEvent(doc, 'click', onClick, { capture: true });
		plugin.registerDomEvent(doc, 'dblclick', onDoubleClick, { capture: true });
	});
}

/**
 * Obsidian keeps showing the old image after its file changes, so point it at the new version.
 * While the drawing is open for editing only visible images follow each autosave; the rest catch
 * up when the user leaves the editor, which keeps writing smooth.
 */
export function registerEmbedRefresh(plugin: Plugin, isBeingEdited: (file: TFile) => boolean): void {
	const { app } = plugin;
	const images = new EmbedImages();
	const changed = new Set<TFile>();
	const currentUrl = (file: TFile) => versionedUrl(app.vault.getResourcePath(file), file.stat.mtime) + themeOf(plugin.app.workspace.containerEl.ownerDocument);

	plugin.registerEvent(app.vault.on('modify', (file) => {
		if (!(file instanceof TFile) || !isInkPath(file.path)) return;
		changed.add(file);
		const editing = isBeingEdited(file);
		images.update(currentUrl(file), (image) => !editing || image.isShown());
	}));
	const catchUp = () => {
		for (const file of changed) images.update(currentUrl(file), () => true);
	};
	plugin.registerEvent(app.workspace.on('layout-change', catchUp));
	plugin.registerEvent(app.workspace.on('active-leaf-change', catchUp));
	plugin.registerEvent(app.workspace.on('css-change', () => images.showTheme(themeOf(app.workspace.containerEl.ownerDocument))));

	const isDrawing = (image: HTMLImageElement) => isInkPath(fileUrl(image.src));
	const add = (image: HTMLImageElement) => {
		if (!isDrawing(image)) return;
		images.add(image);
		// An image first shown after its file changed can still come from the browser's cache.
		for (const file of changed) images.update(currentUrl(file), (known) => known === image);
		setTheme(image, themeOf(image.ownerDocument));
	};
	const onLoad = (event: Event) => {
		const image = event.target as HTMLImageElement;
		if (image.tagName === 'IMG') add(image);
	};
	// Reading view loads images before it puts them in the page, where the document cannot see it.
	plugin.registerMarkdownPostProcessor((section) => section.addEventListener('load', onLoad, { capture: true }));
	eachDocument(plugin, (doc) => {
		// Load events do not bubble, but they can be captured.
		plugin.registerDomEvent(doc, 'load', onLoad, { capture: true });
		for (const image of Array.from(doc.images)) add(image);
	});
}

/** The end of a drawing's address. Nothing on a light theme and system, so those images load only once. */
function themeOf(doc: Document): string {
	if (isDarkTheme(doc)) return '#dark';
	return doc.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches ? '#light' : '';
}

/** The main window and every popout, including ones opened later. */
function eachDocument(plugin: Plugin, visit: (doc: Document) => void): void {
	const { workspace } = plugin.app;
	const seen = new Set<Document>();
	const visitOnce = (doc: Document) => {
		if (seen.has(doc)) return;
		seen.add(doc);
		visit(doc);
	};
	visitOnce(workspace.containerEl.ownerDocument);
	workspace.onLayoutReady(() => {
		workspace.iterateAllLeaves((leaf) => visitOnce(leaf.view.containerEl.ownerDocument));
	});
	plugin.registerEvent(workspace.on('window-open', (_, win) => visitOnce(win.document)));
}

function resolveEmbed(app: App, embed: Element): TFile | null {
	const link = getLinkpath(embed.getAttribute('src') ?? '');
	if (!isInkPath(link)) return null;
	let note = '';
	app.workspace.iterateAllLeaves(({ view }) => {
		if (view instanceof FileView && view.file && view.containerEl.contains(embed)) note = view.file.path;
	});
	return app.metadataCache.getFirstLinkpathDest(link, note);
}

function isOnEditButton(embed: Element, event: MouseEvent): boolean {
	const rect = embed.getBoundingClientRect();
	const style = embed.ownerDocument.defaultView?.getComputedStyle(embed, '::before');
	if (!style) return false;
	const right = rect.right - parseFloat(style.right);
	const top = rect.top + parseFloat(style.top);
	return event.clientX <= right && event.clientX >= right - parseFloat(style.width)
		&& event.clientY >= top && event.clientY <= top + parseFloat(style.height);
}
