// Rebuilds the hard samples with the local toolchain (make hard | hard-go | hard-rust | hard-all).
//
//   hard       sample/hard/vault, vault.upx, secret.enc       needs gcc and upx
//   hard-go    sample/hard-go/vault-go, secret.enc            needs go
//   hard-rust  sample/hard-rust/vault-rs, secret.enc          needs cargo
//   todo       sample/todo/todo.exe (todo on Linux)           Windows: clang + the SDK's winsqlite3.lib; Linux: cc + libsqlite3-dev
//
// The hard builds run the fresh binary once, because that is what produces secret.enc from secret.txt.
// The hard targets are Linux ELF files, so those only work on Linux (on Windows use WSL: `wsl make hard-all`).
// `todo` builds on Windows and Linux; `all` means the three hard samples.
// The built files are committed, so you only need this after editing a sample's source.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const die = (m) => {
	console.error(m);
	process.exit(1);
};

function sh(dir, cmd, args, env = {}) {
	console.log(`$ ${cmd} ${args.join(' ')}`);
	const r = spawnSync(cmd, args, {
		cwd: join(root, dir),
		stdio: 'inherit',
		env: { ...process.env, ...env },
	});
	if (r.error) {
		die(`${cmd} not found: install it first (${r.error.code})`);
	}
	if (r.status !== 0) {
		die(`${cmd} failed (exit ${r.status})`);
	}
}
const ls = (dir, ...files) => sh(dir, 'ls', ['-l', ...files]);

const LINUX_ONLY = ['hard', 'hard-go', 'hard-rust'];
const BUILDS = {
	todo() {
		const d = 'sample/todo';
		if (process.platform === 'win32') {
			sh(d, 'clang', [
				'-O0',
				'-D_CRT_SECURE_NO_WARNINGS',
				'-fms-runtime-lib=dll',
				'-o',
				'todo.exe',
				'todo.c',
				'-lwinsqlite3',
			]);
		} else {
			sh(d, 'cc', ['-O0', '-fno-stack-protector', '-o', 'todo', 'todo.c', '-lsqlite3']);
		}
		let exe = 'todo';
		if (process.platform === 'win32') {
			exe = 'todo.exe';
		}
		ls(d, exe);
	},
	hard() {
		const d = 'sample/hard';
		sh(d, 'gcc', ['-O2', '-static', '-s', '-fno-stack-protector', '-o', 'vault', 'vault.c']);
		sh(d, 'upx', ['--best', '-q', '-o', 'vault.upx', 'vault']);
		sh(d, './vault', []);
		ls(d, 'vault', 'vault.upx', 'secret.enc');
	},
	'hard-go'() {
		const d = 'sample/hard-go';
		sh(d, 'go', ['build', '-trimpath', '-ldflags=-s -w', '-o', 'vault-go', '.'], {
			CGO_ENABLED: '0',
			GOTOOLCHAIN: 'local',
		});
		sh(d, './vault-go', []);
		ls(d, 'vault-go', 'secret.enc');
	},
	'hard-rust'() {
		const d = 'sample/hard-rust';
		sh(d, 'cargo', ['build', '--release', '--locked'], {
			RUSTFLAGS: '-C target-feature=+crt-static',
		});
		if (!existsSync(join(root, d, 'target/release/vault-rs'))) {
			die('cargo did not produce target/release/vault-rs');
		}
		copyFileSync(join(root, d, 'target/release/vault-rs'), join(root, d, 'vault-rs'));
		sh(d, './vault-rs', []);
		ls(d, 'vault-rs', 'secret.enc');
	},
};

const which = process.argv[2];
let todo = [which];
if (which === 'all') {
	todo = LINUX_ONLY;
}
if (!todo.every((n) => BUILDS[n])) {
	die(`usage: node scripts/build-samples.mjs <${Object.keys(BUILDS).join('|')}|all>`);
}
if (process.platform !== 'linux' && todo.some((n) => LINUX_ONLY.includes(n))) {
	die(
		`the hard samples are Linux ELF programs and must run once to write secret.enc, so they build on Linux only (this is ${process.platform}).\n` +
			'Use WSL (`wsl make hard-all`) or a Linux machine. The built binaries are already in sample/, so you can skip this.'
	);
}

for (const n of todo) {
	BUILDS[n]();
}
