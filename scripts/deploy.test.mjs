import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it } from 'vitest';
import { FILES, deploy } from './deploy.mjs';

let root;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'inkframe-'));
	mkdirSync(join(root, 'build'));
	for (const file of FILES) writeFileSync(join(root, 'build', file), file);
});

const vault = (name) => {
	const path = join(root, name);
	mkdirSync(path, { recursive: true });
	return path;
};

it('copies the three plugin files', () => {
	const path = vault('test vault');
	deploy(join(root, 'build'), path);
	for (const file of FILES) {
		expect(readFileSync(join(path, '.obsidian/plugins/inkframe', file), 'utf8')).toBe(file);
	}
});

it.each(['Second Brain', 'second brain', 'Second Brain/nested'])('refuses %s', (name) => {
	expect(() => deploy(join(root, 'build'), vault(name))).toThrow(/Second Brain/);
});

it('refuses a symlink that points into the main vault', () => {
	const link = join(root, 'innocent');
	symlinkSync(vault('Second Brain'), link);
	expect(() => deploy(join(root, 'build'), link)).toThrow(/Second Brain/);
});

it('refuses a plugin folder that is linked into the main vault', () => {
	const path = vault('test');
	mkdirSync(join(path, '.obsidian'));
	symlinkSync(vault('Second Brain'), join(path, '.obsidian/plugins'));
	expect(() => deploy(join(root, 'build'), path)).toThrow(/Second Brain/);
});

it('refuses a vault that does not exist instead of creating it', () => {
	expect(() => deploy(join(root, 'build'), join(root, 'typo'))).toThrow(/tidak ditemukan/);
});
