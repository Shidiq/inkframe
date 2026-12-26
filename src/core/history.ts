const LIMIT = 200;

/** Undo and redo over values that are never changed in place. */
export class History<T> {
	private past: T[] = [];
	private future: T[] = [];

	constructor(public present: T) {}

	get canUndo(): boolean {
		return this.past.length > 0;
	}

	get canRedo(): boolean {
		return this.future.length > 0;
	}

	push(next: T): void {
		this.past.push(this.present);
		if (this.past.length > LIMIT) this.past.shift();
		this.present = next;
		this.future = [];
	}

	undo(): void {
		this.step(this.past, this.future);
	}

	redo(): void {
		this.step(this.future, this.past);
	}

	private step(from: T[], to: T[]): void {
		if (from.length === 0) return;
		to.push(this.present);
		this.present = from.pop() as T;
	}
}
