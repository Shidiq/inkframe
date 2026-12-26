import { expect, it } from 'vitest';
import { isValidFolder, saveFolder } from './save-folder';

it.each([
	['obsidian', 'Lampiran', 'kuliah/a.md', null],
	['vault', 'Lampiran/Tinta', 'kuliah/a.md', 'Lampiran/Tinta'],
	['vault', ' /Lampiran//Tinta/ ', 'kuliah/a.md', 'Lampiran/Tinta'],
	['vault', '', 'kuliah/a.md', ''],
	['vault', '../../luar', 'kuliah/a.md', 'luar'],
	['note', '', 'kuliah/seismik/a.md', 'kuliah/seismik'],
	['note', 'tinta', 'kuliah/a.md', 'kuliah/tinta'],
	['note', 'tinta', 'a.md', 'tinta'],
	['note', '', '', ''],
] as const)('%s with "%s" for "%s"', (place, folder, note, expected) => {
	expect(saveFolder(place, folder, note)).toBe(expected);
});

it.each([
	['', true],
	['Lampiran/Tinta 2026', true],
	['.obsidian', false],
	['a/../b', false],
	['a:b', false],
	['a#b', false],
	['[a]', false],
])('validates "%s"', (folder, expected) => expect(isValidFolder(folder)).toBe(expected));
