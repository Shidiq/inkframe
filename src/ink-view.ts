import { FileView, type Menu, Notice, Scope, type TFile, type WorkspaceLeaf, debounce, getLinkpath, requestUrl } from 'obsidian';
import { type Pasted, imageIn, readClipboardImage } from './core/clipboard';
import { INK_SUFFIX, conflictPath, isInkPath } from './core/embed-link';
import { History } from './core/history';
import { readPicture } from './core/image';
import { decodeInkSvg, encodeInkSvg, prepareInkSvg } from './core/ink-svg';
import { InkSurface } from './core/ink-surface';
import { SaveSession } from './core/save-session';
import { type LoadResult, PAGE_WIDTH, type Scene, fitsPage, inkArea, newScene, sceneArea, toInfinite, toPage } from './core/scene';
import { type Kind, kindOf } from './core/shape';
import { FilePicker } from './file-picker';
import type InkFramePlugin from './main';
import { ScaleModal } from './scale-modal';
import { STRINGS } from './strings';
import { isDarkTheme } from './theme';
import { TOOLBAR_SIDES, Toolbar } from './toolbar';

export const INK_VIEW_TYPE = 'inkframe';

const AUTOSAVE_MS = 1000;
const PAGE_WIDTHS = [PAGE_WIDTH, 1024, 1280];
/** Beyond this, writing in the frame becomes hard to read in a note. */
const MAX_FRAME_WIDTH = PAGE_WIDTH * 2;
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'heic', 'heif', 'svg'];
/** Whose colours and sizes the toolbar offers for a mixed selection. */
const STYLE_ORDER: readonly Kind[] = ['pen', 'text', 'note', 'highlighter'];

export class InkView extends FileView {
	private session: SaveSession<Scene> | null = null;
	private history = new History<Scene>(newScene());
	private surface: InkSurface | null = null;
	private toolbar: Toolbar | null = null;
	private frameWarning: HTMLElement | null = null;
	private autosave = debounce(() => void this.session?.save(), AUTOSAVE_MS, true);

	constructor(leaf: WorkspaceLeaf, private plugin: InkFramePlugin) {
		super(leaf);
		this.scope = new Scope(this.app.scope);
		this.scope.register(['Mod'], 'z', () => this.stepByKey('undo'));
		this.scope.register(['Mod', 'Shift'], 'z', () => this.stepByKey('redo'));
		for (const key of ['Backspace', 'Delete']) this.scope.register([], key, (event) => this.deleteSelection(event));
	}

	getViewType(): string {
		return INK_VIEW_TYPE;
	}

	getDisplayText(): string {
		return this.file?.name.slice(0, -INK_SUFFIX.length) ?? STRINGS.drawingName;
	}

	getIcon(): string {
		return 'pencil';
	}

	onload(): void {
		super.onload();
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file === this.file) void this.session?.externalChange();
		}));
		this.registerEvent(this.app.workspace.on('css-change', () => this.refreshControls()));
		const documents = new Set<Document>();
		const listen = (doc: Document) => {
			if (documents.has(doc)) return;
			documents.add(doc);
			this.registerDomEvent(doc, 'paste', (event) => this.onPaste(event));
			// iPadOS can end a background app without any further event.
			this.registerDomEvent(doc, 'visibilitychange', () => {
				if (doc.hidden) void this.saveNow();
			});
		};
		listen(this.containerEl.ownerDocument);
		this.register(this.containerEl.onWindowMigrated((win) => listen(win.document)));
		this.registerEvent(this.app.workspace.on('quit', (tasks) => {
			this.surface?.finishText();
			if (this.session) tasks.addPromise(this.session.save());
		}));
	}

	async onLoadFile(file: TFile): Promise<void> {
		await super.onLoadFile(file);
		this.contentEl.addClass('inkframe-view');
		this.session = this.createSession(file);
		await this.session.externalChange();
	}

	async onUnloadFile(file: TFile): Promise<void> {
		// Input stops first, so nothing can be drawn after the final save.
		this.closeEditor();
		this.autosave.cancel();
		const { session } = this;
		this.session = null;
		await session?.save();
		await super.onUnloadFile(file);
	}

	onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		if (!this.surface) return;
		const scene = this.history.present;
		if (scene.mode === 'infinite') {
			menu.addItem((item) => item
				.setSection('inkframe')
				.setTitle(STRINGS.autoFrame)
				.setIcon('scan')
				.setChecked(scene.frame === null)
				.setDisabled(scene.frame === null)
				.onClick(() => this.change({ ...scene, frame: null })));
			menu.addItem((item) => item
				.setSection('inkframe')
				.setTitle(STRINGS.toPage)
				.setIcon('file')
				.onClick(() => {
					const convert = () => this.change(toPage(scene));
					if (fitsPage(scene)) convert();
					else new ScaleModal(this.app, convert).open();
				}));
			return;
		}
		menu.addItem((item) => item
			.setSection('inkframe')
			.setTitle(STRINGS.toInfinite)
			.setIcon('expand')
			.onClick(() => this.change(toInfinite(scene))));
		const inkRight = scene.strokes.reduce((right, { samples }) => samples.reduce((max, { x }) => Math.max(max, x), right), 0);
		for (const width of PAGE_WIDTHS) {
			menu.addItem((item) => item
				.setSection('inkframe')
				.setTitle(STRINGS.pageWidth(width))
				.setIcon('move-horizontal')
				.setChecked(width === scene.width)
				// A narrower page would cut ink off.
				.setDisabled(width < inkRight)
				.onClick(() => this.change({ ...scene, width })));
		}
	}

	private createSession(file: TFile): SaveSession<Scene> {
		const { vault } = this.app;
		return new SaveSession<Scene>({
			encode: encodeInkSvg,
			decode: decodeInkSvg,
			getScene: () => this.history.present,
			reload: (result) => this.reload(file, result),
			exists: () => vault.getFileByPath(file.path) !== null,
			read: () => vault.read(file),
			process: async (update) => { await vault.process(file, update); },
			writeCopy: async (text, path) => {
				const copy = path === null ? null : vault.getFileByPath(path);
				if (!copy) return (await vault.create(conflictPath(file.path, new Date()), text)).path;
				await vault.modify(copy, text);
				return copy.path;
			},
			onConflict: (path) => new Notice(STRINGS.conflict(path), 0),
			onError: (error) => {
				console.error('InkFrame', error);
				new Notice(STRINGS.saveFailed);
			},
		});
	}

	private reload(file: TFile, result: LoadResult<Scene>): void {
		if (result.ok) this.history = new History(result.scene);
		// While the drawing is being closed, nothing may open it again.
		if (!this.session) return;
		if (!result.ok) {
			this.closeEditor();
			this.contentEl.createDiv({ cls: 'inkframe-notice', text: STRINGS.readOnly[result.reason] });
			this.contentEl.createEl('img', { cls: 'inkframe-image', attr: { src: this.app.vault.getResourcePath(file), alt: file.name } });
			return;
		}
		if (this.surface) {
			this.surface.show(result.scene);
			this.refreshControls();
		} else if (this.file === file) {
			this.openEditor(result.scene);
		}
	}

	private openEditor(scene: Scene): void {
		this.contentEl.empty();
		const host = this.contentEl.createDiv({ cls: 'inkframe-surface' });
		this.frameWarning = this.contentEl.createDiv({ cls: 'inkframe-warning', text: STRINGS.wideFrame, attr: { role: 'status' } });
		this.showToolbarSide();
		this.surface = new InkSurface(host, scene, (next) => this.change(next));
		const { brushes } = this.plugin;
		this.surface.brush = brushes.brush;
		const { surface } = this;
		surface.textLabel = STRINGS.typeText;
		surface.onSelect = () => this.toolbar?.refresh();
		surface.onLink = (link) => void this.openLink(link);
		this.toolbar = new Toolbar(this.contentEl, {
			brushes,
			background: () => this.history.present.background,
			canUndo: () => this.history.canUndo,
			canRedo: () => this.history.canRedo,
			brushChanged: () => this.plugin.refreshBrushes(),
			setBackground: (background) => this.change({ ...this.history.present, background }),
			isTransparent: () => this.history.present.transparent === true,
			toggleTransparent: () => {
				const scene = this.history.present;
				this.change({ ...scene, transparent: scene.transparent ? undefined : true });
			},
			isDark: () => this.isDark(),
			undo: () => this.step('undo'),
			redo: () => this.step('redo'),
			moveToolbar: () => this.plugin.moveToolbar(),
			exportDrawing: (format) => {
				if (this.file) void this.plugin.exportDrawing(this.file, format);
			},
			isInfinite: () => this.history.present.mode === 'infinite',
			isFraming: () => surface.framing,
			toggleFraming: () => {
				surface.framing = !surface.framing;
				this.refreshControls();
			},
			showFrame: () => surface.showArea(sceneArea(this.history.present)),
			styledKind: () => {
				const kinds = surface.styled.map((stroke) => kindOf(stroke.tool));
				return STYLE_ORDER.find((kind) => kinds.includes(kind)) ?? null;
			},
			hasLink: () => surface.selectedLink !== null,
			openLink: () => {
				if (surface.selectedLink) void this.openLink(surface.selectedLink);
			},
			insertLink: () => this.chooseNote(),
			insertImage: () => this.chooseImage(),
			pasteImage: () => void this.pasteImage(),
			hasSelection: () => surface.selection.length > 0,
			restyle: (kind, style) => surface.restyle(kind, style),
			duplicateSelection: () => surface.duplicateSelection(),
			deleteSelection: () => surface.deleteSelection(),
			showInk: () => surface.showArea(inkArea(this.history.present) ?? sceneArea(this.history.present)),
		});
		this.refreshControls();
		this.plugin.showScribbleTip();
		void prepareInkSvg(scene);
	}

	private chooseImage(): void {
		new FilePicker(this.app, {
			placeholder: STRINGS.chooseImage,
			accepts: (file) => IMAGE_EXTENSIONS.includes(file.extension.toLowerCase()) && !isInkPath(file.path),
			label: (file) => file.path,
			choose: (file) => void this.addImage(async () => {
				const type = file.extension.toLowerCase() === 'svg' ? 'image/svg+xml' : '';
				return new Blob([await this.app.vault.readBinary(file)], { type });
			}),
		}).open();
	}

	private chooseNote(): void {
		new FilePicker(this.app, {
			placeholder: STRINGS.chooseNote,
			accepts: (file) => file.extension === 'md',
			label: (file) => file.path.slice(0, -'.md'.length),
			choose: (file) => {
				const { brushes } = this.plugin;
				brushes.select('lasso');
				this.plugin.refreshBrushes();
				const link = this.app.metadataCache.fileToLinktext(file, this.file?.path ?? '');
				this.surface?.addText({ tool: 'text', ...brushes.styleOf('text') }, `[[${link}]]`);
			},
		}).open();
	}

	/** In a tab of its own, so the drawing stays open. */
	private async openLink(link: string): Promise<void> {
		const source = this.file?.path ?? '';
		// Obsidian would create a note that is missing.
		if (this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link), source)) await this.app.workspace.openLinkText(link, source, 'tab');
		else new Notice(STRINGS.linkNotFound(link));
	}

	private isDark(): boolean {
		return this.history.present.transparent === true && isDarkTheme(this.containerEl.ownerDocument);
	}

	private async pasteImage(): Promise<void> {
		let image: Pasted | null;
		try {
			image = await readClipboardImage(this.containerEl.ownerDocument);
		} catch (error) {
			console.error('InkFrame', error);
			new Notice(STRINGS.pasteFailed);
			return;
		}
		if (image) await this.addPasted(image);
		else new Notice(STRINGS.noImageCopied);
	}

	/** Cmd+V. Leaves other views and text fields alone. */
	private onPaste(event: ClipboardEvent): void {
		const target = event.target as HTMLElement;
		if (!this.surface || this.app.workspace.getActiveViewOfType(InkView) !== this) return;
		if (this.surface.isTyping || target.isContentEditable || target.tagName === 'INPUT') return;
		const image = imageIn(event.clipboardData);
		if (!image) return;
		event.preventDefault();
		void this.addPasted(image);
	}

	private async addPasted(image: Pasted): Promise<void> {
		if (typeof image !== 'string') return this.addImage(() => Promise.resolve(image));
		const notice = new Notice(STRINGS.downloading, 0);
		await this.addImage(async () => {
			const { headers, arrayBuffer } = await requestUrl(image);
			const type = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? '';
			return new Blob([arrayBuffer], { type: type.split(';')[0]?.trim() });
		}, STRINGS.downloadFailed);
		notice.hide();
	}

	private async addImage(load: () => Promise<Blob>, failure = STRINGS.imageFailed): Promise<void> {
		const { surface } = this;
		try {
			const picture = await readPicture(await load(), this.containerEl.ownerDocument);
			// The drawing can have been closed in the meantime.
			if (!surface || surface !== this.surface) return;
			this.plugin.brushes.select('lasso');
			this.plugin.refreshBrushes();
			surface.addPicture(picture);
		} catch (error) {
			console.error('InkFrame', error);
			new Notice(failure);
		}
	}

	/** Writes what is not saved yet, for others that read the file. */
	async saveNow(): Promise<void> {
		this.surface?.finishText();
		await this.session?.save();
	}

	private closeEditor(): void {
		this.surface?.destroy();
		this.surface = null;
		this.toolbar = null;
		this.frameWarning = null;
		this.contentEl.empty();
	}

	refreshBrush(): void {
		if (this.surface) {
			this.surface.brush = this.plugin.brushes.brush;
			this.surface.framing = false;
		}
		this.toolbar?.refresh();
	}

	private refreshControls(): void {
		const scene = this.history.present;
		if (this.surface) this.surface.darkPaper = this.isDark() ? this.contentEl.getCssPropertyValue('--background-primary') || '#1e1e1e' : null;
		this.toolbar?.refresh();
		this.frameWarning?.toggle(scene.mode === 'infinite' && sceneArea(scene).width > MAX_FRAME_WIDTH);
	}

	showToolbarSide(): void {
		for (const side of TOOLBAR_SIDES) {
			this.contentEl.toggleClass(`inkframe-toolbar-${side}`, side === this.plugin.settings.toolbarSide);
		}
	}

	private change(scene: Scene): void {
		this.history.push(scene);
		this.afterChange();
	}

	/** Leaves the keys alone while a name is typed in the tab's title. */
	private deleteSelection(event: KeyboardEvent): false | undefined {
		const target = event.target as HTMLElement;
		if (!this.surface?.selection.length || target.isContentEditable || this.surface.isTyping || target.tagName === 'INPUT') return undefined;
		this.surface.deleteSelection();
		return false;
	}

	/** While text is typed, the keys undo typing. */
	private stepByKey(direction: 'undo' | 'redo'): false | undefined {
		return this.surface?.isTyping ? undefined : this.step(direction);
	}

	private step(direction: 'undo' | 'redo'): false {
		if (this.surface) {
			this.surface.finishText();
			this.history[direction]();
			this.afterChange();
		}
		return false;
	}

	private afterChange(): void {
		this.surface?.show(this.history.present);
		this.refreshControls();
		this.autosave();
	}
}
