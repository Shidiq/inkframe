/** Where new files go: where Obsidian puts attachments, in one folder of the vault, or near the note. */
export type SavePlace = 'obsidian' | 'vault' | 'note';

/** The folder for a new file, with '' for the top of the vault, or null when Obsidian decides. */
export function saveFolder(place: SavePlace, folder: string, notePath: string): string | null {
	if (place === 'obsidian') return null;
	const base = place === 'note' ? notePath.split('/').slice(0, -1) : [];
	// Obsidian does not see hidden folders, and '..' would leave the vault.
	return [...base, ...partsOf(folder).filter((part) => !part.startsWith('.'))].join('/');
}

/** Without characters that file systems or links to the file cannot hold. */
export function isValidFolder(folder: string): boolean {
	return !/[\\:*?"<>|#^[\]]/.test(folder) && !partsOf(folder).some((part) => part.startsWith('.'));
}

function partsOf(folder: string): string[] {
	return folder.split('/').map((part) => part.trim()).filter((part) => part !== '');
}
