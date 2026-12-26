// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readClipboardImage } from './clipboard';

const photo = new File(['x'], 'foto.jpg', { type: 'image/jpeg' });
const note = new File(['x'], 'catatan.txt', { type: 'text/plain' });

/** As on an iPad: `paste` sends an event with these files, or nothing when the user declines. */
function pasteCommand(files: File[] | null, address = ''): void {
	Object.assign(document, {
		queryCommandSupported: () => true,
		execCommand: () => {
			if (!files) return false;
			const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files, getData: (type: string) => (type === 'text/uri-list' ? address : '') } });
			document.querySelector('.inkframe-paste')?.dispatchEvent(event);
			return true;
		},
	});
}

/** As on a Mac. */
function clipboardItems(...types: string[]): void {
	Object.assign(document, { queryCommandSupported: () => false });
	vi.stubGlobal('navigator', { clipboard: { read: () => Promise.resolve([{ types, getType: () => Promise.resolve(photo) }]) } });
}

afterEach(() => vi.unstubAllGlobals());

describe('on an iPad', () => {
	it('takes a photo from a paste event, without the rest of the app seeing it', async () => {
		pasteCommand([note, photo]);
		const seen = vi.fn();
		document.addEventListener('paste', seen);
		expect(await readClipboardImage(document)).toBe(photo);
		expect(seen).not.toHaveBeenCalled();
		expect(document.body.children).toHaveLength(0);
	});

	it('tells an empty clipboard from a declined one', async () => {
		pasteCommand([note]);
		expect(await readClipboardImage(document)).toBeNull();
		pasteCommand(null);
		await expect(readClipboardImage(document)).rejects.toThrow();
		expect(document.body.children).toHaveLength(0);
	});
});

describe('an image copied in Safari on an iPad', () => {
	it('is the image itself when Safari hands that over', async () => {
		pasteCommand([photo], 'https://example.com/halaman');
		expect(await readClipboardImage(document)).toBe(photo);
	});

	it('is only its address for WebP and other formats', async () => {
		pasteCommand([], '# komentar\r\nhttps://example.com/a.webp\r\nhttps://example.com/b.webp');
		expect(await readClipboardImage(document)).toBe('https://example.com/a.webp');
	});

	it('is nothing when the address is not on the web', async () => {
		pasteCommand([], 'obsidian://open?vault=x');
		expect(await readClipboardImage(document)).toBeNull();
	});
});

describe('on a Mac', () => {
	it('reads the image among other types', async () => {
		clipboardItems('text/html', 'image/png');
		expect(await readClipboardImage(document)).toBe(photo);
	});

	it('finds nothing when only text was copied', async () => {
		clipboardItems('text/plain');
		expect(await readClipboardImage(document)).toBeNull();
	});
});
