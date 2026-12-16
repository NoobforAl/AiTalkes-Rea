// Rebuilds the samples with the local toolchain (make sample | todo | hard | hard-go | hard-rust | hard-all).
//
//   easy       sample/easy/weakcrypt.exe, secret.enc          needs clang
//   hard       sample/hard/vault, vault.upx, secret.enc       needs gcc and upx
//   hard-go    sample/hard-go/vault-go, secret.enc            needs go
//   hard-rust  sample/hard-rust/vault-rs, secret.enc          needs cargo
//   todo       sample/todo/todo.exe (todo on Linux)           Windows: clang + the SDK's winsqlite3.lib; Linux: cc + libsqlite3-dev
//   todo-hidden  sample/todo/todo_hidden.exe (todo_hidden on Linux)  todo, with its SQL schema XOR-hidden; same toolchain
//
// The easy and hard builds run the fresh binary once, because that is what produces secret.enc from secret.txt.
// The hard targets are Linux ELF files, so those only work on Linux (on Windows use WSL: `wsl make hard-all`).
// `easy` and `todo` build on Windows and Linux; `all` means the three hard samples.
// The built files are committed, so you only need this after editing a sample's source.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/**
 * Prints an error and ends the program.
 * @param {string} m
 * @returns {never}
 */
const die = (m) => {
	console.error(m);
	process.exit(1);
};

/**
 * Runs a command, shows its output, and ends the program when it fails.
 * @param {string} dir  working directory, relative to the repository root
 * @param {string} cmd
 * @param {string[]} args
 * @param {Record<string, string>} [env]  extra environment variables
 * @returns {void}
 */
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
/**
 * Lists the files a build produced.
 * @param {string} dir
 * @param {...string} files
 * @returns {void}
 */
const ls = (dir, ...files) => sh(dir, 'ls', ['-l', ...files]);

// No debug information in the samples: -g0 emits none, and on Windows /DEBUG:NONE keeps the linker from writing a
// .pdb or a debug directory (with the build machine's paths) into the exe; elsewhere -s strips the symbol table.
// The hard builds strip too: gcc -s, go -ldflags=-s -w, and Cargo's release profile (strip = true).
/** The clang flags of the easy samples. */
const CLANG_FLAGS = ['-O0', '-g0', '-D_CRT_SECURE_NO_WARNINGS'];
if (process.platform === 'win32') {
	CLANG_FLAGS.push('-fms-runtime-lib=dll', '-Wl,/DEBUG:NONE');
} else {
	CLANG_FLAGS.push('-s');
}

/** The samples that are Linux ELF files. */
const LINUX_ONLY = ['hard', 'hard-go', 'hard-rust'];
/**
 * How to build each sample.
 * @type {Record<string, () => void>}
 */
const BUILDS = {
	/** weakcrypt.exe, then one run of it to write secret.enc. */
	easy() {
		const d = 'sample/easy';
		sh(d, 'clang', [...CLANG_FLAGS, '-o', 'weakcrypt.exe', 'weakcrypt.c']);
		sh(d, join(root, d, 'weakcrypt.exe'), []); // reads secret.txt, writes secret.enc
		ls(d, 'weakcrypt.exe', 'secret.enc');
	},
	/** The SQLite to-do app. */
	todo() {
		const d = 'sample/todo';
		if (process.platform === 'win32') {
			sh(d, 'clang', [...CLANG_FLAGS, '-o', 'todo.exe', 'todo.c', '-lwinsqlite3']);
		} else {
			sh(d, 'cc', [
				'-O0',
				'-g0',
				'-s',
				'-fno-stack-protector',
				'-o',
				'todo',
				'todo.c',
				'-lsqlite3',
			]);
		}
		let exe = 'todo';
		if (process.platform === 'win32') {
			exe = 'todo.exe';
		}
		ls(d, exe);
	},
	/** The to-do app with its SQL hidden from `strings`. */
	'todo-hidden'() {
		const d = 'sample/todo';
		if (process.platform === 'win32') {
			sh(d, 'clang', [
				...CLANG_FLAGS,
				'-o',
				'todo_hidden.exe',
				'todo_hidden_sql.c',
				'-lwinsqlite3',
			]);
		} else {
			sh(d, 'cc', [
				'-O0',
				'-g0',
				'-s',
				'-fno-stack-protector',
				'-o',
				'todo_hidden',
				'todo_hidden_sql.c',
				'-lsqlite3',
			]);
		}
		let exe = 'todo_hidden';
		if (process.platform === 'win32') {
			exe = 'todo_hidden.exe';
		}
		ls(d, exe);
	},
	/** The C vault, its UPX-packed copy, and secret.enc. */
	hard() {
		const d = 'sample/hard';
		sh(d, 'gcc', ['-O2', '-static', '-s', '-fno-stack-protector', '-o', 'vault', 'vault.c']);
		sh(d, 'upx', ['--best', '-q', '-o', 'vault.upx', 'vault']);
		sh(d, './vault', []);
		ls(d, 'vault', 'vault.upx', 'secret.enc');
	},
	/** The Go vault and its secret.enc. */
	'hard-go'() {
		const d = 'sample/hard-go';
		sh(d, 'go', ['build', '-trimpath', '-ldflags=-s -w', '-o', 'vault-go', '.'], {
			CGO_ENABLED: '0',
			GOTOOLCHAIN: 'local',
		});
		sh(d, './vault-go', []);
		ls(d, 'vault-go', 'secret.enc');
	},
	/** The Rust vault and its secret.enc. */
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

/** The sample named on the command line, or "all". */
const which = process.argv[2];
/**
 * The samples to build.
 * @type {string[]}
 */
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
