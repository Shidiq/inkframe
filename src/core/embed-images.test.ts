// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { EmbedImages, versionedUrl } from './embed-images';

const all = () => true;
let images: EmbedImages;

function image(src: string): HTMLImageElement {
	const element = document.createElement('img');
	element.src = src;
	document.body.appendChild(element);
	images.add(element);
	return element;
}

beforeEach(() => {
	document.body.replaceChildren();
	images = new EmbedImages();
});

it('points an image at the new version of its file', () => {
	const element = image('app://x/a%20b.ink.svg?1');
	images.update('app://x/a%20b.ink.svg?2', all);
	expect(element.src).toBe('app://x/a%20b.ink.svg?2');
});

it('also updates an image the editor has taken out of the page', () => {
	const element = image('app://x/a.ink.svg?1');
	element.remove();
	images.update('app://x/a.ink.svg?2', all);
	expect(element.src).toBe('app://x/a.ink.svg?2');
});

it('leaves other files alone', () => {
	const element = image('app://x/b.ink.svg?1');
	images.update('app://x/a.ink.svg?2', all);
	expect(element.src).toBe('app://x/b.ink.svg?1');
});

it('updates a skipped image on a later call', () => {
	const element = image('app://x/a.ink.svg?1');
	images.update('app://x/a.ink.svg?2', () => false);
	expect(element.src).toBe('app://x/a.ink.svg?1');
	images.update('app://x/a.ink.svg?2', all);
	expect(element.src).toBe('app://x/a.ink.svg?2');
});

it.each([
	['desktop', 'app://x/a.ink.svg?1', 'app://x/a.ink.svg?2'],
	['iPad with Obsidian 1.15, where URLs have no version', 'capacitor://x/a.ink.svg', 'capacitor://x/a.ink.svg'],
])('refreshes on %s', (_name, shown, current) => {
	const element = image(shown);
	images.update(versionedUrl(current, 2), all);
	expect(element.src).toBe(`${shown.split('?')[0]}?2`);
});

it('switches between themes, and keeps the theme of a new version', () => {
	const element = image('app://x/a%23b.ink.svg?1');
	images.showTheme('#dark');
	expect(element.src).toBe('app://x/a%23b.ink.svg?1#dark');
	images.update('app://x/a%23b.ink.svg?2#dark', all);
	expect(element.src).toBe('app://x/a%23b.ink.svg?2#dark');
	images.showTheme('');
	expect(element.src).toBe('app://x/a%23b.ink.svg?2');
});

it('finds the file on an iPad after a theme was added', () => {
	const element = image('capacitor://x/a.ink.svg#dark');
	images.update(`${versionedUrl('capacitor://x/a.ink.svg', 2)}#dark`, all);
	expect(element.src).toBe('capacitor://x/a.ink.svg?2#dark');
});
