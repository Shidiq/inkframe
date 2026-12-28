import { Notice, Platform, Plugin, TFile, type WorkspaceLeaf } from 'obsidian';
import { BrushChoice } from './brushes';
import { insertFromRibbon, registerCommands } from './commands';
import { isInkPath } from './core/embed-link';
import { registerEmbedGestures, registerEmbedRefresh } from './embeds';
import { EXPORTS, type ExportFormat, exportDrawing } from './export';
import { INK_VIEW_TYPE, InkView } from './ink-view';
import { DEFAULT_SETTINGS, InkFrameSettingTab, type Settings } from './settings';
import { STRINGS } from './strings';
import { TOOLBAR_SIDES } from './toolbar';

const SCRIBBLE_TIP_MS = 15000;

export default class InkFramePlugin extends Plugin {
	settings: Settings = { ...DEFAULT_SETTINGS };
	brushes = new BrushChoice();

	async onload(): Promise<void> {
		Object.assign(this.settings, await this.loadData());
		this.registerView(INK_VIEW_TYPE, (leaf) => new InkView(leaf, this));
		registerCommands(this);
		this.addRibbonIcon('pencil-line', STRINGS.ribbon, () => void insertFromRibbon(this));
		this.addSettingTab(new InkFrameSettingTab(this));
		registerEmbedGestures(this, (file) => void this.openDrawing(file));
		registerEmbedRefresh(this, (file) => this.findEditor(file) !== null);
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isInkPath(file.path)) return;
			menu.addItem((item) => item
				.setTitle(STRINGS.editDrawing)
				.setIcon('pencil')
				.onClick(() => void this.openDrawing(file)));
			for (const [format, { title, icon }] of EXPORTS) {
				menu.addItem((item) => item
					.setTitle(title)
					.setIcon(icon)
					.onClick(() => void this.exportDrawing(file, format)));
			}
		}));
	}

	/** One tab per drawing: two editors on the same file would conflict with each other. */
	async openDrawing(file: TFile): Promise<void> {
		const { workspace } = this.app;
		const leaf = this.findEditor(file) ?? workspace.getLeaf('tab');
		await leaf.setViewState({ type: INK_VIEW_TYPE, state: { file: file.path }, active: true });
		await workspace.revealLeaf(leaf);
	}

	async exportDrawing(file: TFile, format: ExportFormat): Promise<void> {
		try {
			const view = this.findEditor(file)?.view;
			if (view instanceof InkView) await view.saveNow();
			await exportDrawing(this.app, file, format, this.app.workspace.containerEl.ownerDocument);
		} catch (error) {
			console.error('InkFrame', error);
			new Notice(STRINGS.exportFailed);
		}
	}

	private findEditor(file: TFile): WorkspaceLeaf | null {
		return this.app.workspace.getLeavesOfType(INK_VIEW_TYPE)
			.find((leaf) => leaf.getViewState().state?.file === file.path) ?? null;
	}

	refreshBrushes(): void {
		this.eachView((view) => view.refreshBrush());
	}

	moveToolbar(): void {
		const next = (TOOLBAR_SIDES.indexOf(this.settings.toolbarSide) + 1) % TOOLBAR_SIDES.length;
		this.settings.toolbarSide = TOOLBAR_SIDES[next] ?? 'left';
		this.showToolbarSide();
		void this.saveData(this.settings);
	}

	showToolbarSide(): void {
		this.eachView((view) => view.showToolbarSide());
	}

	showScribbleTip(): void {
		if (this.settings.scribbleTipShown || !Platform.isIosApp || !Platform.isTablet) return;
		new Notice(STRINGS.scribbleTip, SCRIBBLE_TIP_MS);
		this.settings.scribbleTipShown = true;
		void this.saveData(this.settings);
	}

	private eachView(visit: (view: InkView) => void): void {
		for (const { view } of this.app.workspace.getLeavesOfType(INK_VIEW_TYPE)) {
			if (view instanceof InkView) visit(view);
		}
	}
}
