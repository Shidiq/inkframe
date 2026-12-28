import { afterEach, expect, it, vi } from 'vitest';
import { shareFile } from './share';

const file = new File(['x'], 'Gambar.png', { type: 'image/png' });
const stubShare = (share: () => Promise<void>) => vi.stubGlobal('navigator', { share });

afterEach(() => vi.unstubAllGlobals());

it('hands the file to the system', async () => {
	const share = vi.fn(() => Promise.resolve());
	stubShare(share);
	expect(await shareFile(file)).toBe(true);
	expect(share).toHaveBeenCalledWith({ files: [file] });
});

it('treats a closed share sheet as done', async () => {
	stubShare(() => Promise.reject(new DOMException('', 'AbortError')));
	expect(await shareFile(file)).toBe(true);
});

it('reports that a new tap is needed', async () => {
	stubShare(() => Promise.reject(new DOMException('', 'NotAllowedError')));
	expect(await shareFile(file)).toBe(false);
});

it('passes on other errors', async () => {
	stubShare(() => Promise.reject(new DOMException('', 'DataError')));
	await expect(shareFile(file)).rejects.toThrow();
});
