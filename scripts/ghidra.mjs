// Ghidra (headless) driver for the Makefile. No Docker: Ghidra and a JDK on this machine are all it needs.
//
//   node scripts/ghidra.mjs install                     download Ghidra 12.2 into tools/ (once, a few hundred MB)
//   node scripts/ghidra.mjs where                       print the Ghidra install directory in use
//   node scripts/ghidra.mjs entropy <binary>            Shannon entropy of the whole file (no Ghidra needed)
//   node scripts/ghidra.mjs <mode> <binary> [argument]  info | strings | functions | disasm | decompile | cfg | xrefs | search
//   node scripts/ghidra.mjs gui <binary>                open the Ghidra GUI on a project that holds the analyzed binary
//
// The modes live in scripts/ghidra/ReaDump.java. The first run on a binary imports and analyzes it
// (seconds for a small PE, minutes for a static Go binary); the analyzed program is cached in ghidra-cache/
// and every later run reuses it, so `make disasm`, `make decompile`, ... answer quickly.
//
// Ghidra is found through GHIDRA_INSTALL_DIR, otherwise tools/ghidra*/ (where `install` puts it).
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	createWriteStream,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { userInfo } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/** The repository root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** Where `install` puts Ghidra. */
const toolsDir = join(root, 'tools');
/** The headless project and its cached output. */
const projectDir = join(root, 'ghidra-cache'); // Ghidra rejects project paths with a leading dot
/** The projects the Ghidra window opens. */
const guiDir = join(root, 'ghidra-projects'); // one Ghidra GUI project per binary (make ghidra-easy, ...)
/** Our Java scripts that run inside Ghidra. */
const scriptDir = join(root, 'scripts', 'ghidra');
/** True on Windows, where the launch scripts are .bat files. */
const win = process.platform === 'win32';
/** The analysis modes ReaDump.java knows. */
const MODES = ['info', 'strings', 'functions', 'disasm', 'decompile', 'cfg', 'xrefs', 'search'];
// Pinned to the release line REA (the MCP server the agent uses) supports: Ghidra 12.x, 12.2 or newer. Override with GHIDRA_URL.
/** The release `install` downloads. */
const GHIDRA_URL =
	'https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_12.2_build/ghidra_12.2_PUBLIC_20261016.zip';
/** The SHA-256 that download must have. */
const GHIDRA_SHA256 = '2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67'; // from the release page
/** The folder inside the release zip. */
const GHIDRA_DIR = 'ghidra_12.2_PUBLIC'; // the folder inside that zip
/** The modes that need a function, an address or a byte pattern. */
const NEEDS_ARG = new Set(['disasm', 'decompile', 'cfg', 'xrefs', 'search']);

/**
 * Prints an error and ends the program.
 * @param {string} msg
 * @returns {never}
 */
const die = (msg) => {
	console.error(msg);
	process.exit(1);
};

/* ---------- locating Ghidra and Java ---------- */
/**
 * Path of the analyzeHeadless script in a Ghidra directory.
 * @param {string} dir  Ghidra install directory
 * @returns {string}
 */
const launcher = (dir) => {
	let name = 'analyzeHeadless';
	if (win) {
		name = 'analyzeHeadless.bat';
	}
	return join(dir, 'support', name);
};
/**
 * Finds Ghidra: GHIDRA_INSTALL_DIR first, then the newest one in tools/. Ends the program when
 * GHIDRA_INSTALL_DIR is set but wrong.
 * @returns {string | null}  the install directory, or null when there is none
 */
function findGhidra() {
	const env = process.env.GHIDRA_INSTALL_DIR;
	if (env) {
		if (!existsSync(launcher(env))) {
			die(`GHIDRA_INSTALL_DIR=${env} has no support/analyzeHeadless`);
		}
		return env;
	}
	if (existsSync(toolsDir)) {
		for (const d of readdirSync(toolsDir).sort().reverse()) {
			if (d.startsWith('ghidra') && existsSync(launcher(join(toolsDir, d)))) {
				return join(toolsDir, d);
			}
		}
	}
	return null;
}
/**
 * Ends the program unless `javac` on PATH is version 21 or newer.
 * @returns {void}
 */
function checkJava() {
	const r = spawnSync('javac', ['-version'], { encoding: 'utf8' });
	const v = `${r.stdout}${r.stderr}`.match(/javac (?<major>\d+)/);
	if (r.error || !v) {
		die(
			'Ghidra needs a JDK (not only a JRE) on PATH: version 21 or newer, e.g. https://adoptium.net/ (checked: javac)'
		);
	}
	if (Number(v.groups.major) < 21) {
		die(`Ghidra needs JDK 21 or newer; found javac ${v.groups.major}`);
	}
}

/* ---------- install ---------- */
/**
 * Downloads Ghidra into tools/, checks its SHA-256 and extracts it. Does nothing when it is already there.
 * @returns {Promise<void>}
 */
async function install() {
	checkJava();
	const have = findGhidra();
	const custom = process.env.GHIDRA_INSTALL_DIR || process.env.GHIDRA_URL;
	// an older Ghidra in tools/ does not count: REA would refuse it
	if (have && (custom || basename(have) === GHIDRA_DIR)) {
		return console.log(`Ghidra is already installed: ${have}`);
	}
	const url = process.env.GHIDRA_URL || GHIDRA_URL;
	mkdirSync(toolsDir, { recursive: true });
	const zip = join(toolsDir, 'ghidra.zip');
	if (existsSync(zip)) {
		console.log(`using the finished download ${zip}`);
	} else {
		console.log(`downloading ${url}`);
		const res = await fetch(url, { headers: { 'User-Agent': 'node' } });
		if (!res.ok || !res.body) {
			die(`download failed: HTTP ${res.status}`);
		}
		const total = Number(res.headers.get('content-length')) || 0;
		let got = 0;
		let last = 0;
		const body = Readable.fromWeb(res.body);
		body.on('data', (c) => {
			got += c.length;
			if (got - last > 25e6) {
				last = got;
				let of = '';
				if (total) {
					of = ` / ${(total / 1e6).toFixed(0)}`;
				}
				process.stdout.write(`\r  ${(got / 1e6).toFixed(0)}${of} MB   `);
			}
		});
		// write to a .part file first, so an interrupted download is never mistaken for a finished one
		await pipeline(body, createWriteStream(`${zip}.part`));
		renameSync(`${zip}.part`, zip);
		console.log();
	}
	if (url === GHIDRA_URL && sha256(zip) !== GHIDRA_SHA256) {
		die(`${zip} does not match the SHA-256 of the release; delete it and run make ghidra again`);
	}
	console.log('extracting ...');
	// Windows ships bsdtar, which reads zip files. Use it by full path: Git Bash's GNU tar would treat "B:" as a host name.
	// macOS also has bsdtar; Linux has unzip.
	let tar = 'tar';
	if (win) {
		tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
	}
	let x;
	if (process.platform === 'linux') {
		x = spawnSync('unzip', ['-q', '-o', zip, '-d', toolsDir], { stdio: 'inherit' });
	} else {
		x = spawnSync(tar, ['-xf', zip, '-C', toolsDir], { stdio: 'inherit' });
	}
	if (x.status !== 0) {
		die(
			'extracting the zip failed (needs tar on Windows and macOS, unzip on Linux); tools/ghidra.zip is kept, run make ghidra again after fixing that'
		);
	}
	rmSync(zip);
	const dir = findGhidra();
	if (!dir) {
		die('extracted, but no support/analyzeHeadless was found under tools/');
	}
	console.log(`Ghidra installed: ${dir}`);
}

/* ---------- entropy ---------- */
/**
 * Prints the Shannon entropy of a file, in bits per byte (8 = random).
 * @param {string} file
 * @returns {void}
 */
function entropy(file) {
	const buf = readFileSync(file);
	const n = new Float64Array(256);
	for (const b of buf) {
		n[b]++;
	}
	let h = 0;
	for (const c of n) {
		if (c) {
			h -= (c / buf.length) * Math.log2(c / buf.length);
		}
	}
	let verdict = '';
	if (h > 7.2) {
		verdict = '  (high: packed or encrypted?)';
	}
	console.log(
		`${basename(file)}  ${buf.length} bytes  entropy ${h.toFixed(2)} bits/byte${verdict}`
	);
}

/**
 * Content hash of a binary: a rebuilt file is re-analyzed, a copied or touched one is not.
 * @param {string} file
 * @returns {string}  SHA-256 in hex
 */
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/* ---------- headless run ---------- */
/**
 * Starts one of Ghidra's launch scripts. They are .bat files on Windows, which Node can only start through cmd.exe,
 * so the command line is built here.
 * @param {string} file  the script
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptions} options
 * @returns {import('node:child_process').ChildProcess}
 */
function startScript(file, args, options) {
	if (win) {
		const line = [file, ...args].map((a) => `"${a}"`).join(' ');
		return spawn('cmd.exe', ['/d', '/s', '/c', `"${line}"`], {
			...options,
			windowsVerbatimArguments: true,
		});
	}
	return spawn(file, args, options);
}
/**
 * Runs analyzeHeadless to the end and collects everything it prints. Never rejects: a failed start gives code 1.
 * @param {string} dir  Ghidra install directory
 * @param {string[]} args
 * @returns {Promise<{ code: number | null, log: string }>}
 */
const headless = (dir, args) =>
	new Promise((res) => {
		const p = startScript(launcher(dir), args, { stdio: ['ignore', 'pipe', 'pipe'] });
		let log = '';
		p.stdout.on('data', (c) => {
			log += c;
		});
		p.stderr.on('data', (c) => {
			log += c;
		});
		p.on('close', (code) => res({ code, log }));
		p.on('error', (e) => res({ code: 1, log: String(e) }));
	});

/**
 * Runs one analysis mode on a binary and prints the result. The first run on a binary imports and analyzes it.
 * @param {string} mode  one of MODES
 * @param {string | undefined} binary  path of the file to analyze
 * @param {string | undefined} arg  function, address, byte pattern or filter, depending on the mode
 * @returns {Promise<void>}
 */
async function run(mode, binary, arg) {
	const dir =
		findGhidra() ?? die('Ghidra is not installed. Run: make ghidra   (or set GHIDRA_INSTALL_DIR)');
	checkJava();
	if (!binary || !existsSync(binary)) {
		die(`${mode}: binary not found: ${binary ?? '(none; pass T=path/to/binary)'}`);
	}
	if (NEEDS_ARG.has(mode) && !arg) {
		die(`${mode} needs an argument (F=<function or 0xADDRESS>, or HEX=<bytes> for search)`);
	}
	if (/["&|<>^%]/.test(arg ?? '')) {
		die(`the argument may not contain any of  " & | < > ^ %`);
	}

	const file = resolve(binary);
	const name = basename(file);
	mkdirSync(projectDir, { recursive: true });
	const stamp = join(projectDir, `${name}.stamp`);
	const fresh = `${resolve(file)} ${sha256(file)} ${resolve(dir)}`;
	const cached = existsSync(stamp) && readFileSync(stamp, 'utf8') === fresh;
	const outFile = join(projectDir, `${name}.${mode}.out`);
	rmSync(outFile, { force: true });

	const post = ['-scriptPath', scriptDir, '-postScript', 'ReaDump.java', outFile, mode];
	if (arg) {
		post.push(arg);
	}
	let args = [projectDir, 'rea', '-import', file, '-overwrite', ...post];
	if (cached) {
		args = [projectDir, 'rea', '-process', name, '-noanalysis', '-readOnly', ...post];
	}
	if (!cached) {
		console.error(`analyzing ${name} (first run on this file, cached in ghidra-cache/) ...`);
	}

	const { code, log } = await headless(dir, args);
	if (process.env.GHIDRA_VERBOSE) {
		console.error(log);
	}
	if (!cached && code === 0) {
		writeFileSync(stamp, fresh);
	}
	if (code !== 0 || !existsSync(outFile)) {
		const tail = log
			.split(/\r?\n/)
			.filter((l) => /ERROR|Exception|Unsupported|JAVA|java/i.test(l))
			.slice(-12)
			.join('\n');
		die(
			`Ghidra failed (exit ${code}).\n${tail || log.slice(-1500)}\n(set GHIDRA_VERBOSE=1 for the full log)`
		);
	}
	process.stdout.write(readFileSync(outFile, 'utf8'));
}

/* ---------- projector settings: a readable Ghidra for a big screen ---------- */
// Ghidra's default look (small grey text on a pale background) is unreadable from the back of a room. The GUI gets its
// own settings directory, ghidra-settings/, so your own Ghidra is untouched: a high-contrast light theme (Flat Light,
// black text, darker comment and label colors), big bold monospaced listing and decompiler fonts, and a UI scale for
// menus, trees and icons. The scale is 1.25 by default; GHIDRA_UI_SCALE=1.5 makes everything bigger.
// Your changes in the GUI are kept in ghidra-settings/; the theme file itself is rewritten on every start.
/** Ghidra's settings for the projector window, separate from your own. */
const settingsDir = join(root, 'ghidra-settings');
/** The projector theme, in Ghidra's theme file format. */
const THEME = `name = Projector
lookAndFeel = Flat Light
useDarkDefaults = false

font.monospaced = monospaced-bold-18
font.standard = dialog-plain-14
font.table.base = dialog-plain-14

color.fg = #000000
color.fg.listing.comment.auto = #444444
color.fg.listing.comment.eol = #0b3d91
color.fg.listing.comment.plate = #222222
color.fg.listing.comment.post = #0b3d91
color.fg.listing.comment.pre = #3b0a91
color.fg.listing.comment.repeatable = #8a3b00
color.fg.listing.comment.ref.repeatable = #0b3d91
color.fg.listing.bytes = #0b3d91
color.fg.listing.bytes.alignment = #444444
color.fg.listing.constant = #006400
color.fg.listing.function.param.auto = #444444
color.fg.listing.label.non.primary = #555500
color.fg.listing.register = #6b5b00
color.fg.listing.xref.offcut = #444444
color.fg.listing.flow.arrow.inactive = #888888
color.fg.decompiler.comment = #5a1fa0
color.fg.decompiler.constant = #006400
color.fg.decompiler.variable = #5a5a00
`;
/**
 * One line of a Java .properties file, with the value escaped.
 * @param {string} k
 * @param {string} v
 * @returns {string}
 */
const props = (k, v) => `${k}=${v.replace(/\\/g, '\\\\').replace(/:/g, '\\:')}\n`;
/**
 * Writes the projector theme, and selects it on the first start only, so later changes in Ghidra are kept.
 * @param {string} ghidraDir  Ghidra install directory
 * @returns {string}  the settings directory to start Ghidra with
 */
function projectorSettings(ghidraDir) {
	// -Dapplication.settingsdir is a base: Ghidra keeps its files in <base>/<user>-ghidra/<ghidra_version>/
	const userDir = join(settingsDir, `${userInfo().username}-ghidra`, basename(ghidraDir));
	mkdirSync(userDir, { recursive: true });
	const theme = join(settingsDir, 'projector.theme');
	writeFileSync(theme, THEME);
	// choose the projector theme once; after that the file is Ghidra's own and your changes stay
	const marker = join(userDir, 'projector.applied');
	if (!existsSync(marker)) {
		const prefs = join(userDir, 'preferences');
		/** @type {string[]} */
		let old = [];
		if (existsSync(prefs)) {
			old = readFileSync(prefs, 'utf8').split(/\r?\n/);
		}
		const keep = old.filter((l) => l && !/^(?:Theme|GhidraShowWhatsNew|SHOW_TIPS)=/.test(l));
		keep.push(
			props('Theme', `File:${theme}`).trim(),
			'GhidraShowWhatsNew=false',
			'SHOW_TIPS=false'
		);
		writeFileSync(prefs, `${keep.join('\n')}\n`);
		writeFileSync(marker, 'projector theme selected\n');
	}
	return settingsDir;
}

// scripts/ghidra/OpenGui.java is our own Ghidra main class: it starts the normal GUI and then opens the program in the
// CodeBrowser, so nobody has to find the exe in the project. It is packaged as a tiny external Ghidra module
// (ghidra-settings/module/lib/ReaOpenGui.jar) that Ghidra loads through -Dghidra.external.modules.
/**
 * Compiles OpenGui.java into a small Ghidra module, when it is missing or older than its source.
 * @param {string} dir  Ghidra install directory
 * @returns {string}  the module directory
 */
function compileOpenGui(dir) {
	const src = join(scriptDir, 'OpenGui.java');
	const out = join(settingsDir, 'classes');
	const mod = join(settingsDir, 'module');
	const jar = join(mod, 'lib', 'ReaOpenGui.jar');
	if (!existsSync(jar) || statSync(jar).mtimeMs < statSync(src).mtimeMs) {
		/** @type {string[]} */
		const jars = [];
		/**
		 * Collects the .jar files in every lib/ folder below `d`.
		 * @param {string} d
		 * @param {number} depth  how deep we are; stops after 4 levels
		 * @returns {void}
		 */
		const walk = (d, depth) => {
			for (const e of readdirSync(d, { withFileTypes: true })) {
				const f = join(d, e.name);
				if (e.isDirectory() && depth < 4) {
					walk(f, depth + 1);
				} else if (e.name.endsWith('.jar') && basename(d) === 'lib') {
					jars.push(f);
				}
			}
		};
		for (const m of ['Framework', 'Features']) {
			walk(join(dir, 'Ghidra', m), 0);
		}
		rmSync(out, { recursive: true, force: true });
		mkdirSync(out, { recursive: true });
		mkdirSync(join(mod, 'lib'), { recursive: true });
		/**
		 * @param {string} what  "compile" or "package"
		 * @param {import('node:child_process').SpawnSyncReturns<string>} r
		 * @returns {never}
		 */
		const fail = (what, r) =>
			die(`could not ${what} OpenGui (needs a JDK 21+ with javac and jar on PATH):
${r.error?.message ?? r.stdout + r.stderr}`);
		const c = spawnSync('javac', ['-nowarn', '-cp', jars.join(delimiter), '-d', out, src], {
			encoding: 'utf8',
		});
		if (c.error || c.status !== 0) {
			fail('compile', c);
		}
		const j = spawnSync('jar', ['cf', jar, '-C', out, '.'], { encoding: 'utf8' });
		if (j.error || j.status !== 0) {
			fail('package', j);
		}
		writeFileSync(join(mod, 'Module.manifest'), '');
	}
	return mod;
}

/* ---------- GUI: a real Ghidra project per binary, opened in the Ghidra window ---------- */
// The headless cache (ghidra-cache/) is locked while a command runs and is meant to be thrown away, so the GUI gets
// its own project in ghidra-projects/<name>/. The binary is imported and analyzed once (the same auto-analysis as
// `make info`); later runs just reopen the project, so your renames and comments are still there.
// ghidra-projects/<name>.stamp holds the SHA-256 of the binary that was imported: when the binary is rebuilt, the
// project is imported again so the window always shows the latest build (notes made on the old build are replaced).
// The program opens in the CodeBrowser by itself (scripts/ghidra/OpenGui.java).
/**
 * Opens the Ghidra window on a binary. The window keeps running after this program ends.
 * @param {string | undefined} binary
 * @returns {Promise<void>}
 */
async function gui(binary) {
	const dir =
		findGhidra() ?? die('Ghidra is not installed. Run: make ghidra   (or set GHIDRA_INSTALL_DIR)');
	checkJava();
	if (!binary || !existsSync(binary)) {
		die(`gui: binary not found: ${binary ?? '(none)'}   (run make targets first)`);
	}
	const file = resolve(binary);
	const name = basename(file).replace(/\.[^.]*$/, '') || basename(file);
	const gpr = join(guiDir, `${name}.gpr`);
	const stamp = join(guiDir, `${name}.stamp`);
	const hash = sha256(file);
	mkdirSync(guiDir, { recursive: true });

	const had = existsSync(gpr);
	const current = had && existsSync(stamp) && readFileSync(stamp, 'utf8') === hash;
	if (!current) {
		let why = 'first time only; a static Go or Rust binary takes minutes';
		if (had) {
			why = 'the binary changed since the last import';
		}
		console.error(
			`importing and analyzing ${basename(file)} into ghidra-projects/${name} (${why}) ...`
		);
		const { code, log } = await headless(dir, [guiDir, name, '-import', file, '-overwrite']);
		if (process.env.GHIDRA_VERBOSE) {
			console.error(log);
		}
		if (code !== 0 || !existsSync(gpr)) {
			const tail = log
				.split(/\r?\n/)
				.filter((l) => /ERROR|Exception|Unsupported|JAVA|java/i.test(l))
				.slice(-12)
				.join('\n');
			let hint = '';
			if (/LockException|locked/i.test(log)) {
				hint =
					'\nThe project is open in a Ghidra window: close that window, then run this again to load the new build.';
			} else if (!had) {
				rmSync(join(guiDir, `${name}.rep`), { recursive: true, force: true });
			}
			die(
				`Ghidra failed (exit ${code}).\n${tail || log.slice(-1500)}${hint}\n(set GHIDRA_VERBOSE=1 for the full log)`
			);
		}
		writeFileSync(stamp, hash);
	}

	console.error(`opening Ghidra on ${gpr}`);
	console.error(`${basename(file)} opens in the CodeBrowser by itself`);
	const settings = projectorSettings(dir);
	const scale = Number(process.env.GHIDRA_UI_SCALE) || 1.25;
	const modDir = compileOpenGui(dir);
	const logFd = openSync(join(settingsDir, 'launch.log'), 'w'); // what Ghidra printed while starting (look here if no window opens)
	const vmargs = `-Dapplication.settingsdir=${settings} -Dflatlaf.uiScale=${scale} -Dghidra.external.modules=${modDir}`;
	// Ghidra gets its own settings directory (theme, fonts, no first-run dialogs), so your own Ghidra setup is untouched.
	// launch in "fg" mode, started detached: make returns while the window stays open.
	let launch = join(dir, 'support', 'launch.sh');
	if (win) {
		launch = join(dir, 'support', 'launch.bat');
	}
	const p = startScript(
		launch,
		['fg', 'jdk', 'Ghidra', '', vmargs, 'rea.OpenGui', gpr, basename(file)],
		{ detached: true, stdio: ['ignore', logFd, logFd], windowsHide: true }
	);
	p.on('error', (e) => die(`could not start Ghidra: ${e.message}`));
	p.unref();
}

/* ---------- main ---------- */
const [cmd, a1, a2] = process.argv.slice(2);
if (cmd === 'install') {
	await install();
} else if (cmd === 'where') {
	console.log(findGhidra() ?? die('Ghidra is not installed. Run: make ghidra'));
} else if (cmd === 'entropy') {
	if (!(a1 && existsSync(a1))) {
		die('entropy: pass T=path/to/binary');
	}
	entropy(a1);
} else if (cmd === 'gui') {
	await gui(a1);
} else if (MODES.includes(cmd)) {
	await run(cmd, a1, a2);
} else {
	die(
		`usage: node scripts/ghidra.mjs install | where | entropy <binary> | gui <binary> | <${MODES.join('|')}> <binary> [argument]`
	);
}
