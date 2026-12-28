import { Menu, setIcon } from 'obsidian';
import { type BrushChoice, PALETTES } from './brushes';
import { shownColor } from './core/dark';
import { BACKGROUNDS, type Background } from './core/scene';
import { type Kind, SHAPE_TOOLS, type ShapeTool, TEXT_TOOLS, type TextTool } from './core/shape';
import { EXPORTS, type ExportFormat } from './export';
import { STRINGS } from './strings';

const OBJECT_TOOLS = [...SHAPE_TOOLS, ...TEXT_TOOLS];
const OBJECT_ICONS: Record<ShapeTool | TextTool, string> = {
	rectangle: 'square',
	ellipse: 'circle',
	line: 'slash',
	arrow: 'move-up-right',
	text: 'type',
	note: 'sticky-note',
};

export const TOOLBAR_SIDES = ['left', 'right', 'bottom'] as const;
export type ToolbarSide = (typeof TOOLBAR_SIDES)[number];

export interface ToolbarHost {
	brushes: BrushChoice;
	background(): Background;
	canUndo(): boolean;
	canRedo(): boolean;
	brushChanged(): void;
	setBackground(background: Background): void;
	isTransparent(): boolean;
	toggleTransparent(): void;
	/** Whether ink is light now, on dark paper. */
	isDark(): boolean;
	undo(): void;
	redo(): void;
	moveToolbar(): void;
	exportDrawing(format: ExportFormat): void;
	isInfinite(): boolean;
	isFraming(): boolean;
	toggleFraming(): void;
	showFrame(): void;
	showInk(): void;
	/** Whose colours and sizes apply to the selection or the text being typed, or null without either. */
	styledKind(): Kind | null;
	restyle(kind: Kind, style: { color?: string; size?: number }): void;
	hasSelection(): boolean;
	/** Whether the selection is a link to a note. */
	hasLink(): boolean;
	openLink(): void;
	insertLink(): void;
	insertImage(): void;
	pasteImage(): void;
	duplicateSelection(): void;
	deleteSelection(): void;
}

export class Toolbar {
	private el: HTMLElement;
	private updates: (() => void)[] = [];

	constructor(parent: HTMLElement, private host: ToolbarHost) {
		this.el = parent.createDiv({ cls: 'inkframe-toolbar', attr: { role: 'toolbar', 'aria-label': STRINGS.toolbar } });
		// Keeps the focus, and with it the keyboard, in text that is being typed.
		this.el.addEventListener('mousedown', (event) => event.preventDefault());
		this.addTools();
		this.addColors();
		this.addSizes();
		this.addFrameTools(parent);
		this.addSelectionTools(parent);
		this.addActions();
		this.refresh();
	}

	refresh(): void {
		for (const update of this.updates) update();
	}

	private addTools(): void {
		const { brushes } = this.host;
		const group = this.group();
		const tools = [
			{ tool: 'pen', icon: 'pencil', label: STRINGS.pen },
			{ tool: 'highlighter', icon: 'highlighter', label: STRINGS.highlighter },
			{ tool: 'eraser', icon: 'eraser', label: STRINGS.eraser },
			{ tool: 'lasso', icon: 'lasso', label: STRINGS.lasso },
		] as const;
		for (const { tool, icon, label } of tools) {
			const button = this.button(group, label, () => this.changeBrush(() => brushes.select(tool)), icon);
			this.pressedWhen(button, () => !this.host.isFraming() && brushes.tool === tool);
		}
		const objects = this.button(group, STRINGS.objects, (event) => this.showObjects(event));
		this.updates.push(() => {
			const chosen = OBJECT_TOOLS.find((tool) => tool === brushes.tool);
			setIcon(objects, chosen ? OBJECT_ICONS[chosen] : 'shapes');
			objects.setAttribute('aria-label', chosen ? `${STRINGS.objects}: ${STRINGS.object[chosen]}` : STRINGS.objects);
			objects.setAttribute('aria-pressed', String(!this.host.isFraming() && chosen !== undefined));
		});
	}

	private addColors(): void {
		const { brushes } = this.host;
		const group = this.group();
		const { host } = this;
		const colorAt = (i: number) => PALETTES[host.styledKind() ?? brushes.kind].colors[i];
		PALETTES.pen.colors.forEach((_, i) => {
			const button = this.button(group, '', () => this.changeStyle({ color: colorAt(i)?.value }));
			const swatch = button.createSpan({ cls: 'inkframe-swatch' });
			this.updates.push(() => {
				const color = colorAt(i);
				if (!color) return;
				const dark = host.isDark();
				swatch.setCssProps({ '--inkframe-swatch': shownColor(host.styledKind() ?? brushes.kind, color.value, dark) });
				button.setAttribute('aria-label', STRINGS.color(dark && color.darkName ? color.darkName : color.name));
			});
			this.pressedWhen(button, () => this.stylesBrush() && brushes.color === colorAt(i)?.value);
		});
	}

	private addSizes(): void {
		const { host } = this;
		const { brushes } = host;
		const group = this.group();
		STRINGS.sizes.pen.forEach((_, i) => {
			const size = () => PALETTES[host.styledKind() ?? brushes.kind].sizes[i];
			const button = this.button(group, '', () => this.changeStyle({ size: size() }));
			button.createSpan({ cls: `inkframe-size inkframe-size-${i}` });
			this.updates.push(() => button.setAttribute('aria-label', STRINGS.sizes[host.styledKind() ?? brushes.kind][i] ?? ''));
			this.pressedWhen(button, () => this.stylesBrush() && brushes.size === size());
		});
	}

	/** Apart from the toolbar, which has no room left on an iPad held sideways. */
	private addFrameTools(parent: HTMLElement): void {
		const { host } = this;
		const group = parent.createDiv({ cls: 'inkframe-frame-tools', attr: { role: 'toolbar', 'aria-label': STRINGS.frame } });
		const adjust = this.button(group, STRINGS.adjustFrame, () => host.toggleFraming(), 'crop');
		this.pressedWhen(adjust, () => host.isFraming());
		this.button(group, STRINGS.showFrame, () => host.showFrame(), 'scan');
		this.button(group, STRINGS.showInk, () => host.showInk(), 'expand');
		this.updates.push(() => group.toggle(host.isInfinite()));
	}

	private addSelectionTools(parent: HTMLElement): void {
		const { host } = this;
		const group = parent.createDiv({ cls: 'inkframe-selection-tools', attr: { role: 'toolbar', 'aria-label': STRINGS.selection } });
		const link = this.button(group, STRINGS.openLink, () => host.openLink(), 'file-symlink');
		this.updates.push(() => link.toggle(host.hasLink()));
		this.button(group, STRINGS.duplicate, () => host.duplicateSelection(), 'copy');
		this.button(group, STRINGS.remove, () => host.deleteSelection(), 'trash-2');
		this.updates.push(() => group.toggle(host.hasSelection()));
	}

	private addActions(): void {
		const { host } = this;
		const group = this.group();
		const undo = this.button(group, STRINGS.undo, () => host.undo(), 'undo-2');
		const redo = this.button(group, STRINGS.redo, () => host.redo(), 'redo-2');
		this.updates.push(() => {
			undo.disabled = !host.canUndo();
			redo.disabled = !host.canRedo();
		});
		this.button(group, STRINGS.more, (event) => this.showMore(event), 'ellipsis');
	}

	private showObjects(event: MouseEvent): void {
		const { brushes } = this.host;
		const menu = new Menu();
		for (const tool of OBJECT_TOOLS) {
			menu.addItem((item) => item
				.setTitle(STRINGS.object[tool])
				.setIcon(OBJECT_ICONS[tool])
				.setChecked(brushes.tool === tool)
				.onClick(() => this.changeBrush(() => brushes.select(tool))));
		}
		menu.addSeparator();
		menu.addItem((item) => item.setTitle(STRINGS.insertImage).setIcon('image').onClick(() => this.host.insertImage()));
		menu.addItem((item) => item.setTitle(STRINGS.pasteImage).setIcon('clipboard-paste').onClick(() => this.host.pasteImage()));
		menu.addItem((item) => item.setTitle(STRINGS.insertLink).setIcon('link').onClick(() => this.host.insertLink()));
		menu.showAtMouseEvent(event);
	}

	private showMore(event: MouseEvent): void {
		const menu = new Menu();
		for (const background of BACKGROUNDS) {
			menu.addItem((item) => item
				.setTitle(STRINGS.backgrounds[background])
				.setChecked(this.host.background() === background)
				.onClick(() => this.host.setBackground(background)));
		}
		menu.addSeparator();
		menu.addItem((item) => item
			.setTitle(STRINGS.transparent)
			.setChecked(this.host.isTransparent())
			.onClick(() => this.host.toggleTransparent()));
		menu.addItem((item) => item
			.setTitle(STRINGS.moveToolbar)
			.setIcon('move')
			.onClick(() => this.host.moveToolbar()));
		for (const [format, { title, icon }] of EXPORTS) {
			menu.addItem((item) => item
				.setTitle(title)
				.setIcon(icon)
				.onClick(() => this.host.exportDrawing(format)));
		}
		menu.showAtMouseEvent(event);
	}

	/** Of the selection, or else of what is drawn next. While text is typed, of both. */
	private changeStyle(style: { color?: string; size?: number }): void {
		const kind = this.host.styledKind();
		const stylesBrush = this.stylesBrush();
		if (kind) this.host.restyle(kind, style);
		if (stylesBrush) this.changeBrush(() => this.host.brushes.change(style));
	}

	private stylesBrush(): boolean {
		const kind = this.host.styledKind();
		return kind === null || kind === this.host.brushes.tool;
	}

	private changeBrush(change: () => void): void {
		change();
		this.host.brushChanged();
	}

	private group(): HTMLElement {
		return this.el.createDiv({ cls: 'inkframe-toolbar-group' });
	}

	private button(parent: HTMLElement, label: string, onClick: (event: MouseEvent) => void, icon?: string): HTMLButtonElement {
		const button = parent.createEl('button', { cls: 'inkframe-button clickable-icon', attr: { 'aria-label': label } });
		if (icon) setIcon(button, icon);
		button.addEventListener('click', onClick);
		return button;
	}

	private pressedWhen(button: HTMLButtonElement, isPressed: () => boolean): void {
		this.updates.push(() => button.setAttribute('aria-pressed', String(isPressed())));
	}
}
