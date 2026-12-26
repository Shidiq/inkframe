import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const FILES = ['main.js', 'manifest.json', 'styles.css'];

function assertNotMainVault(path) {
	if (/second brain/i.test(path)) {
		throw new Error(`Ditolak: "${path}" mengandung "Second Brain" (vault utama).`);
	}
}

export function deploy(buildDir, vault) {
	assertNotMainVault(vault);
	if (!existsSync(vault)) throw new Error(`Vault tidak ditemukan: ${vault}`);

	// Resolve symlinks one level at a time, before mkdir can write through one of them.
	let target = realpathSync(vault);
	assertNotMainVault(target);
	for (const part of ['.obsidian', 'plugins', 'inkframe']) {
		target = join(target, part);
		if (existsSync(target)) target = realpathSync(target);
		assertNotMainVault(target);
		mkdirSync(target, { recursive: true });
	}

	for (const file of FILES) copyFileSync(join(buildDir, file), join(target, file));
	return target;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const root = dirname(dirname(fileURLToPath(import.meta.url)));
	try {
		const envFile = join(root, '.env.local');
		if (!existsSync(envFile)) throw new Error('.env.local belum ada. Lihat README.');
		const env = parseEnv(readFileSync(envFile, 'utf8'));
		if (!env.VAULT_PATH) throw new Error('VAULT_PATH belum diisi di .env.local.');
		for (const vault of [env.VAULT_PATH, env.VAULT_PATH_IPAD]) {
			if (vault) console.log(`Terpasang di ${deploy(root, vault)}`);
		}
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
