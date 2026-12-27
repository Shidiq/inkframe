import { expect, it } from 'vitest';
import { conflictPath, embedLinkAt } from './embed-link';

it.each([
	['![[a.ink.svg]]', 5, 'a.ink.svg'],
	['teks ![[folder/a b.ink.svg|300]] teks', 8, 'folder/a b.ink.svg'],
	['![x](a%20b.ink.svg)', 3, 'a b.ink.svg'],
	['![x](<a b.ink.svg>)', 3, 'a b.ink.svg'],
	['![](a%20(conflict%202026-01-05%20070809).ink.svg)', 3, 'a (conflict 2026-01-05 070809).ink.svg'],
	['![[satu.ink.svg]] ![[dua.ink.svg]]', 20, 'dua.ink.svg'],
	['teks ![[a.ink.svg]]', 0, 'a.ink.svg'],
	['![[foto.svg]]', 3, null],
	['[[a.ink.svg]]', 3, null],
	['![x](%E0%A4%A.ink.svg)', 3, null],
])('%s at %i', (line, ch, expected) => expect(embedLinkAt(line, ch)).toBe(expected));

it('names the conflict copy next to the original', () => {
	expect(conflictPath('kuliah/a.b.ink.svg', new Date(2026, 0, 5, 7, 8, 9))).toBe('kuliah/a.b (conflict 2026-01-05 070809).ink.svg');
});
