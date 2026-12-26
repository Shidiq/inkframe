import { Notice, Platform, Plugin, TFile, type WorkspaceLeaf } from 'obsidian';
import { BrushChoice } from './brushes';
import { registerCommands } from './commands';
import { isInkPath } from './core/embed-link';
import { registerEmbedGestures, registerEmbedRefresh } from './embeds';
import { INK_VIEW_TYPE, InkView } from './ink-view';
import { STRINGS } from './strings';
import { TOOLBAR_SIDES, type ToolbarSide } from './toolbar';

interface Settings {
	toolbarSide: ToolbarSide;
	scribbleTipShown: boolean;
}

const SCRIBBLE_TIP_MS = 15000;

export default class InkFramePlugin extends Plugin {
	settings: Settings = { toolbarSide: 'left', scribbleTipShown: false };
	brushes = new BrushChoice();

	async onload(): Promise<void> {
		Object.assign(this.settings, await this.loadData());
		this.registerView(INK_VIEW_TYPE, (leaf) => new InkView(leaf, this));
		registerCommands(this);
		registerEmbedGestures(this, (file) => void this.openDrawing(file));
		registerEmbedRefresh(this, (file) => this.findEditor(file) !== null);
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isInkPath(file.path)) return;
			menu.addItem((item) => item
				.setTitle(STRINGS.editDrawing)
				.setIcon('pencil')
				.onClick(() => void this.openDrawing(file)));
		}));
	}

	/** One tab per drawing: two editors on the same file would conflict with each other. */
	async openDrawing(file: TFile): Promise<void> {
		const { workspace } = this.app;
		const leaf = this.findEditor(file) ?? workspace.getLeaf('tab');
		await leaf.setViewState({ type: INK_VIEW_TYPE, state: { file: file.path }, active: true });
		await workspace.revealLeaf(leaf);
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
		this.eachView((view) => view.showToolbarSide());
		void this.saveData(this.settings);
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
