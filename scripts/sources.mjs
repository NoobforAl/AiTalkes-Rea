// The source code behind the file paths on the slides: click a path and a popup shows it (deck/js/sources.js).
//
//   node scripts/sources.mjs        write deck/casts/sources.json (make sources)
//
// Our own files are stored whole. REA is stored in parts, from the tag the slides quote, so it needs a clone of
// github.com/morluto/rea in rea/; without one the REA entries already in sources.json are kept.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './targets.mjs';

/** The file the popup reads. */
const OUT = join(root, 'deck', 'casts', 'sources.json');
/** The REA version the slides quote. */
const TAG = 'rea-agents-7.2.0';

/**
 * Our files. `hot`: the start of the first and last line of each part the slide shows.
 * @type {Record<string, { path: string, lang: string, hot: string[][] }>}
 */
const OURS = {
	weakcrypt: {
		path: 'sample/easy/weakcrypt.c',
		lang: 'c',
		hot: [['static void weak_encrypt', '}']],
	},
	todo: { path: 'sample/todo/todo.c', lang: 'c', hot: [['static int cmd_add', '}']] },
	'mini-decompile': {
		path: 'agent/mini-rea.mjs',
		lang: 'js',
		hot: [
			['async function ghidra', '}'],
			["\t'decompile',", ');'],
		],
	},
	'mini-decrypt': {
		path: 'agent/mini-rea.mjs',
		lang: 'js',
		hot: [
			["\t'try_decrypt',", ');'],
			['await server.connect', 'await server.connect'],
		],
	},
};

/**
 * REA files at TAG. `parts`: line ranges to store; `hot`: the lines the slide shows.
 * @type {Record<string, { path: string, lang: string, parts: number[][], hot: string }>}
 */
const REA = {
	'rea-contract': {
		path: 'src/contracts/officialToolContracts.ts',
		lang: 'js',
		parts: [[317, 353]],
		hot: '329-340',
	},
	'rea-launcher': {
		path: 'src/ghidra/GhidraLauncher.ts',
		lang: 'js',
		parts: [[1089, 1305]],
		hot: '1094-1100,1299-1304',
	},
	'rea-bridge': {
		path: 'bridge/ghidra/ReaGhidraBridge.java',
		lang: 'js',
		parts: [
			[732, 786],
			[6656, 6703],
		],
		hot: '734,746,748,769,781-785,6674-6678',
	},
	'rea-evidence': {
		path: 'src/domain/evidence.ts',
		lang: 'js',
		parts: [[529, 589]],
		hot: '547-565,568-569',
	},
};

/**
 * Splits a file into lines, whatever its line endings.
 * @param {string} text
 * @returns {string[]}
 */
const toLines = (text) => text.replace(/\r\n/g, '\n').trimEnd().split('\n');

/**
 * Stores one of our files whole.
 * @param {{ path: string, lang: string, hot: string[][] }} spec  an entry of OURS
 * @returns {import('../deck/js/types.js').SourceFile}
 */
function ours({ path, lang, hot }) {
	const lines = toLines(readFileSync(join(root, path), 'utf8'));
	const ranges = hot.map(([first, last]) => {
		const a = lines.findIndex((l) => l.startsWith(first));
		const b = lines.findIndex((l, i) => i >= a && l.startsWith(last));
		if (a < 0 || b < 0) {
			throw new Error(`${path}: "${first}" ... "${last}" not found, update scripts/sources.mjs`);
		}
		return `${a + 1}-${b + 1}`;
	});
	return { path, lang, hot: ranges.join(','), parts: [{ start: 1, text: lines.join('\n') }] };
}

/**
 * Reads a file of the REA clone at TAG, whatever is checked out there.
 * @param {string} path
 * @returns {string}
 */
function gitShow(path) {
	const r = spawnSync('git', ['-C', join(root, 'rea'), 'show', `${TAG}:${path}`], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	});
	if (r.status !== 0) {
		throw new Error(`rea/ has no ${TAG}:${path}. Run: git -C rea fetch --tags`);
	}
	return r.stdout;
}

/**
 * Stores the parts of a REA file, with a link to it on GitHub.
 * @param {{ path: string, lang: string, parts: number[][], hot: string }} spec  an entry of REA
 * @returns {import('../deck/js/types.js').SourceFile}
 */
function rea({ path, lang, hot, parts }) {
	const lines = toLines(gitShow(path));
	return {
		path,
		lang,
		hot,
		version: 'REA 7.2.0',
		url: `https://github.com/morluto/rea/blob/${TAG}/${path}#L${hot.match(/\d+/)[0]}`,
		parts: parts.map(([a, b]) => ({ start: a, text: lines.slice(a - 1, b).join('\n') })),
	};
}

/**
 * What goes into sources.json, by the id in `data-source`.
 * @type {Record<string, import('../deck/js/types.js').SourceFile>}
 */
const files = {};
for (const [id, spec] of Object.entries(OURS)) {
	files[id] = ours(spec);
}
/** REA's MIT license, which has to travel with its code. */
let license = '';
if (existsSync(join(root, 'rea', '.git'))) {
	license = gitShow('LICENSE').trim();
	for (const [id, spec] of Object.entries(REA)) {
		files[id] = rea(spec);
	}
} else {
	const old = JSON.parse(readFileSync(OUT, 'utf8'));
	license = old.reaLicense;
	for (const id of Object.keys(REA)) {
		files[id] = old.files[id];
	}
	console.log('no clone in rea/: kept the REA code already in sources.json');
}
writeFileSync(OUT, `${JSON.stringify({ reaLicense: license, files }, null, '\t')}\n`);
console.log(`deck/casts/sources.json: ${Object.keys(files).length} sources`);
