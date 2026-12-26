import { beforeEach, describe, expect, it } from 'vitest';
import { SaveSession, type LoadResult, type SaveHost } from './save-session';

/** Documents are plain objects here; the text is their name. */
interface Doc { name: string }

let disk: Map<string, string>;
let writes: number;
let present: Doc;
let conflicts: string[];
let errors: number;
let failWrites: boolean;
let beforeCopy: (() => void) | null;
let last: LoadResult<Doc> | null;
let session: SaveSession<Doc>;

const decode = async (text: string): Promise<LoadResult<Doc>> =>
	text.startsWith('!') ? { ok: false, reason: 'corrupt' } : { ok: true, scene: { name: text } };

const host: SaveHost<Doc> = {
	encode: async (doc) => doc.name,
	decode,
	getScene: () => present,
	reload: (result) => {
		last = result;
		if (result.ok) present = result.scene;
	},
	exists: () => disk.has('a'),
	read: async () => disk.get('a') ?? '',
	process: async (update) => {
		if (failWrites) throw new Error('disk full');
		const before = disk.get('a') ?? '';
		const after = update(before);
		if (after !== before) writes++;
		disk.set('a', after);
	},
	writeCopy: async (text) => {
		if (failWrites) throw new Error('disk full');
		disk.set('copy', text);
		beforeCopy?.();
		beforeCopy = null;
		return 'copy';
	},
	onConflict: (path) => conflicts.push(path),
	onError: () => { errors++; },
};

beforeEach(async () => {
	disk = new Map([['a', 'v1']]);
	writes = 0;
	conflicts = [];
	errors = 0;
	failWrites = false;
	beforeCopy = null;
	session = new SaveSession(host);
	await session.externalChange();
});

describe('saving', () => {
	it('does not write when nothing changed', async () => {
		await session.save();
		expect(writes).toBe(0);
	});

	it('does not write when undo leads back to the saved content', async () => {
		present = { name: 'v1' };
		await session.save();
		expect(writes).toBe(0);
	});

	it('writes a change once', async () => {
		present = { name: 'v2' };
		await Promise.all([session.save(), session.save()]);
		expect(disk.get('a')).toBe('v2');
		expect(writes).toBe(1);
	});

	it('ignores the modify event of its own write, even with newer local changes', async () => {
		present = { name: 'v2' };
		await session.save();
		present = { name: 'v3' };
		await session.externalChange();
		expect(present.name).toBe('v3');
		expect(conflicts).toEqual([]);
	});

	it('keeps the change and retries after a failed write', async () => {
		failWrites = true;
		present = { name: 'v2' };
		await session.save();
		expect(errors).toBe(1);
		failWrites = false;
		await session.save();
		expect(disk.get('a')).toBe('v2');
	});
});

describe('changes from another device', () => {
	it('reloads when there are no local changes', async () => {
		disk.set('a', 'remote');
		await session.externalChange();
		expect(present.name).toBe('remote');
		expect(disk.has('copy')).toBe(false);
	});

	it('keeps both versions when the event arrives with local changes', async () => {
		present = { name: 'local' };
		disk.set('a', 'remote');
		await session.externalChange();
		expect(Object.fromEntries(disk)).toEqual({ a: 'remote', copy: 'local' });
		expect(present.name).toBe('remote');
		expect(conflicts).toEqual(['copy']);
	});

	it('keeps both versions when only the save notices the change', async () => {
		present = { name: 'local' };
		disk.set('a', 'remote');
		await session.save();
		expect(Object.fromEntries(disk)).toEqual({ a: 'remote', copy: 'local' });
		expect(present.name).toBe('remote');
	});

	it('includes a stroke drawn while the copy was being written', async () => {
		present = { name: 'local' };
		disk.set('a', 'remote');
		beforeCopy = () => { present = { name: 'local+stroke' }; };
		await session.save();
		expect(disk.get('copy')).toBe('local+stroke');
	});

	it('does not drop local changes when the copy cannot be written', async () => {
		present = { name: 'local' };
		disk.set('a', 'remote');
		failWrites = true;
		await session.externalChange();
		expect(present.name).toBe('local');
		expect(errors).toBe(1);
	});

	it('saves local changes as a copy when the file was deleted', async () => {
		present = { name: 'local' };
		disk.delete('a');
		await session.save();
		expect(Object.fromEntries(disk)).toEqual({ copy: 'local' });
	});
});

describe('unreadable files', () => {
	it('never writes', async () => {
		disk.set('a', '!broken');
		await session.externalChange();
		expect(last).toEqual({ ok: false, reason: 'corrupt' });
		present = { name: 'v9' };
		await session.save();
		expect(disk.get('a')).toBe('!broken');
		expect(disk.has('copy')).toBe(false);
	});

	it('becomes editable again when a good version arrives', async () => {
		disk.set('a', '!broken');
		await session.externalChange();
		disk.set('a', 'fixed');
		await session.externalChange();
		present = { name: 'edited' };
		await session.save();
		expect(disk.get('a')).toBe('edited');
	});
});
