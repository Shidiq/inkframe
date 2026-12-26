import { type App, normalizePath } from 'obsidian';
import { saveFolder } from './core/save-folder';
import type { Settings } from './settings';

/** A free path for a new file, in the folder chosen in the settings. `extension` starts with a dot. */
export async function newFilePath(app: App, settings: Settings, name: string, extension: string, notePath: string): Promise<string> {
	const { savePlace, vaultFolder, noteSubfolder } = settings;
	const folder = saveFolder(savePlace, savePlace === 'vault' ? vaultFolder : noteSubfolder, notePath);
	if (folder === null) {
		const available = await app.fileManager.getAvailablePathForAttachment(name + extension, notePath);
		// Obsidian only knows the last extension: a taken name comes back as "nama.ink 1.svg".
		return available.replace(/\.ink( \d+)\.svg$/, '$1.ink.svg');
	}
	const parent = folder && `${await existingFolder(app, normalizePath(folder))}/`;
	return freePath(app, parent + name, extension);
}

/** The path itself, or with a number when there is such a file. */
export function freePath(app: App, base: string, extension: string): string {
	const taken = new Set(app.vault.getFiles().map(({ path }) => path.toLowerCase()));
	let path = base + extension;
	for (let i = 1; taken.has(path.toLowerCase()); i++) path = `${base} ${i}${extension}`;
	return path;
}

async function existingFolder(app: App, path: string): Promise<string> {
	const { vault } = app;
	if (vault.getFolderByPath(path)) return path;
	// On Mac and iPad, "lampiran" and "Lampiran" are the same folder.
	const sameName = vault.getAllFolders().find((folder) => folder.path.toLowerCase() === path.toLowerCase());
	return (sameName ?? await vault.createFolder(path)).path;
}
