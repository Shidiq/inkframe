/**
 * Remembers every embedded drawing image. Live Preview and Reading view take images out of the
 * page while they are out of sight and put the same element back later, so searching the page
 * misses them.
 */
export class EmbedImages {
	private known = new WeakSet<HTMLImageElement>();
	private refs: WeakRef<HTMLImageElement>[] = [];

	add(image: HTMLImageElement): void {
		if (this.known.has(image)) return;
		this.known.add(image);
		this.refs = this.refs.filter((ref) => ref.deref());
		this.refs.push(new WeakRef(image));
	}

	/** Points every image at the variant for a theme: '#dark', '#light' or ''. */
	showTheme(theme: string): void {
		for (const ref of this.refs) {
			const image = ref.deref();
			if (image) setTheme(image, theme);
		}
	}

	/** `source` is the file's current URL; its query is the version, and its end the theme. */
	update(source: string, shouldUpdate: (image: HTMLImageElement) => boolean): void {
		const file = fileUrl(source);
		for (const ref of this.refs) {
			const image = ref.deref();
			if (!image || image.src === source || fileUrl(image.src) !== file) continue;
			if (shouldUpdate(image)) image.src = source;
		}
	}
}

/** Without the version and the theme. */
export function fileUrl(url: string): string {
	return url.replace(/[?#].*/, '');
}

export function setTheme(image: HTMLImageElement, theme: string): void {
	const source = image.src.replace(/#.*/, '') + theme;
	if (image.src !== source) image.src = source;
}

/** Obsidian 1.15 on iPad leaves the version out of file URLs, so a changed file keeps its URL. */
export function versionedUrl(url: string, mtime: number): string {
	return `${fileUrl(url)}?${mtime}`;
}
