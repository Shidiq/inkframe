import { type App, type Editor, type MarkdownFileInfo, MarkdownView, Notice, type TFile, getLinkpath } from 'obsidian';
import { INK_SUFFIX, embedLinkAt, isInkPath, timestamp } from './core/embed-link';
import { encodeInkSvg } from './core/ink-svg';
import { type Scene, newInfiniteScene, newScene } from './core/scene';
import { FilePicker } from './file-picker';
import type InkFramePlugin from './main';
import { newFilePath } from './new-file';
import { STRINGS } from './strings';

export function registerCommands(plugin: InkFramePlugin): void {
	const { app } = plugin;
	plugin.addCommand({
		id: 'insert-new-drawing',
		name: STRINGS.commands.insertNew,
		editorCallback: (editor, context) => insertNew(plugin, newScene(), editor, context),
	});
	plugin.addCommand({
		id: 'insert-new-canvas',
		name: STRINGS.commands.insertCanvas,
		editorCallback: (editor, context) => insertNew(plugin, newInfiniteScene(), editor, context),
	});
	plugin.addCommand({
		id: 'insert-existing-drawing',
		name: STRINGS.commands.insertExisting,
		editorCallback: (editor, context) => {
			new FilePicker(app, {
				placeholder: STRINGS.chooseDrawing,
				accepts: (file) => isInkPath(file.path),
				label: (file) => file.path.slice(0, -INK_SUFFIX.length),
				choose: (file) => insertEmbed(app, editor, context, file),
			}).open();
		},
	});
	plugin.addCommand({
		id: 'edit-drawing-at-cursor',
		name: STRINGS.commands.editAtCursor,
		editorCheckCallback: (checking, editor, context) => {
			const { line, ch } = editor.getCursor();
			const link = embedLinkAt(editor.getLine(line), ch);
			const file = link && app.metadataCache.getFirstLinkpathDest(getLinkpath(link), context.file?.path ?? '');
			if (!file) return false;
			if (!checking) void plugin.openDrawing(file);
			return true;
		},
	});
}

export async function insertFromRibbon(plugin: InkFramePlugin): Promise<void> {
	const { activeEditor } = plugin.app.workspace;
	const isReading = activeEditor instanceof MarkdownView && activeEditor.getMode() === 'preview';
	if (!activeEditor?.editor || isReading) {
		new Notice(STRINGS.openNoteFirst);
		return;
	}
	const scene = plugin.settings.ribbonMode === 'infinite' ? newInfiniteScene() : newScene();
	await insertNew(plugin, scene, activeEditor.editor, activeEditor);
}

async function insertNew(plugin: InkFramePlugin, scene: Scene, editor: Editor, context: MarkdownFileInfo): Promise<void> {
	const { app, settings } = plugin;
	try {
		const name = `${STRINGS.drawingName} ${timestamp(new Date())}`;
		const path = await newFilePath(app, settings, name, INK_SUFFIX, context.file?.path ?? '');
		const file = await app.vault.create(path, await encodeInkSvg({ ...scene, transparent: settings.transparent || undefined }));
		insertEmbed(app, editor, context, file);
		await plugin.openDrawing(file);
	} catch (error) {
		console.error('InkFrame', error);
		new Notice(STRINGS.createFailed);
	}
}

function insertEmbed(app: App, editor: Editor, context: MarkdownFileInfo, file: TFile): void {
	const link = `!${app.fileManager.generateMarkdownLink(file, context.file?.path ?? '')}`;
	const cursor = editor.getCursor('to');
	editor.replaceRange(link, cursor);
	editor.setCursor({ line: cursor.line, ch: cursor.ch + link.length });
}
