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

	/** `source` is the file's current URL; its query is the version. */
	update(source: string, shouldUpdate: (image: HTMLImageElement) => boolean): void {
		const file = source.split('?')[0];
		for (const ref of this.refs) {
			const image = ref.deref();
			if (!image || image.src === source || image.src.split('?')[0] !== file) continue;
			if (shouldUpdate(image)) image.src = source;
		}
	}
}

/** Obsidian 1.15 on iPad leaves the version out of file URLs, so a changed file keeps its URL. */
export function versionedUrl(url: string, mtime: number): string {
	return `${url.split('?')[0]}?${mtime}`;
}
