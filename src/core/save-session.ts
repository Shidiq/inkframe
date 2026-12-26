import type { LoadResult } from './scene';

export type { LoadResult };

export interface SaveHost<T> {
	encode(scene: T): Promise<string>;
	decode(text: string): Promise<LoadResult<T>>;
	getScene(): T;
	/** Shows what is on disk. Must make `getScene` return the given scene. */
	reload(result: LoadResult<T>): void;
	exists(): boolean;
	read(): Promise<string>;
	/** Atomic read and write. */
	process(update: (current: string) => string): Promise<void>;
	/** Writes a conflict copy, to `path` when one was already made, and returns its path. */
	writeCopy(text: string, path: string | null): Promise<string>;
	onConflict(path: string): void;
	onError(error: unknown): void;
}

/**
 * Keeps one open drawing and its file in step. Jobs run one at a time, so between jobs `base`
 * is always the text this session last read or wrote; anything else on disk came from outside.
 */
export class SaveSession<T> {
	private base: string | null = null;
	/** The scene that `base` holds, or null while the file is unreadable and must not be written. */
	private saved: T | null = null;
	private queue: Promise<void> = Promise.resolve();

	constructor(private host: SaveHost<T>) {}

	save(): Promise<void> {
		return this.enqueue(async () => {
			const scene = this.host.getScene();
			if (!this.isDirty()) return;
			if (!this.host.exists()) {
				this.host.onConflict(await this.copyLocal());
				return;
			}
			const text = await this.host.encode(scene);
			let changedOutside = false;
			if (text !== this.base) {
				await this.host.process((current) => {
					changedOutside = current !== this.base;
					return changedOutside ? current : text;
				});
			}
			if (changedOutside) {
				await this.loadDisk();
			} else {
				this.base = text;
				this.saved = scene;
			}
		});
	}

	/** Call when the file may have changed, including after this session's own writes. */
	externalChange(): Promise<void> {
		return this.enqueue(() => this.loadDisk());
	}

	private isDirty(): boolean {
		return this.saved !== null && this.host.getScene() !== this.saved;
	}

	private async loadDisk(): Promise<void> {
		const text = await this.host.read();
		if (text === this.base) return;
		const result = await this.host.decode(text);
		const copy = this.isDirty() ? await this.copyLocal() : null;
		this.base = text;
		this.saved = result.ok ? result.scene : null;
		this.host.reload(result);
		if (copy !== null) this.host.onConflict(copy);
	}

	/** Repeats when a stroke lands while the copy is being written, so the copy has it too. */
	private async copyLocal(): Promise<string> {
		let path: string | null = null;
		let copied: T;
		do {
			copied = this.host.getScene();
			path = await this.host.writeCopy(await this.host.encode(copied), path);
		} while (copied !== this.host.getScene());
		this.saved = copied;
		return path;
	}

	private enqueue(job: () => Promise<void>): Promise<void> {
		this.queue = this.queue.then(job).catch((error: unknown) => this.host.onError(error));
		return this.queue;
	}
}
