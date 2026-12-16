// The analysis targets: compiled binaries and ciphertext only, copied to targets/ (make targets).
// Sources, plaintext and the answer keys stay in sample/ and solution/, so an agent that is pointed at
// targets/ sees what a real reverse engineer would see.
//
//   node scripts/targets.mjs        copy the files into targets/
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root. */
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Each file in targets/ and where it comes from in the repository.
 * @type {Record<string, string>}
 */
export const TARGETS = {
	'targets/easy/weakcrypt.exe': 'sample/easy/weakcrypt.exe',
	'targets/easy/secret.enc': 'sample/easy/secret.enc',
	'targets/todo/todo.exe': 'sample/todo/todo.exe',
	'targets/todo/todo_hidden.exe': 'sample/todo/todo_hidden.exe',
	'targets/hard/vault': 'sample/hard/vault',
	'targets/hard/vault.upx': 'sample/hard/vault.upx',
	'targets/hard/secret.enc': 'sample/hard/secret.enc',
	'targets/go/vault-go': 'sample/hard-go/vault-go',
	'targets/go/secret.enc': 'sample/hard-go/secret.enc',
	'targets/rust/vault-rs': 'sample/hard-rust/vault-rs',
	'targets/rust/secret.enc': 'sample/hard-rust/secret.enc',
};

/**
 * Copies every target into targets/ and reports the ones that are not built.
 * @returns {number}  how many source files are missing; 0 means all is well
 */
export function stage() {
	let missing = 0;
	for (const [to, from] of Object.entries(TARGETS)) {
		if (!existsSync(join(root, from))) {
			console.error(`missing ${from} (run make hard-all on Linux)`);
			missing++;
			continue;
		}
		mkdirSync(dirname(join(root, to)), { recursive: true });
		copyFileSync(join(root, from), join(root, to));
	}
	console.log(`targets/ ready: ${Object.keys(TARGETS).length - missing} files`);
	return missing;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const missing = stage();
	if (missing > 0) {
		process.exit(1);
	}
}
