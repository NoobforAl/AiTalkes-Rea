// Records REAL runs of Ghidra (headless) and REA against the weakcrypt sample and writes deck/casts/*.json.
// Usage: node scripts/record.mjs   (needs Ghidra from `make ghidra`, a JDK and npx; REA uses the same Ghidra)
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stage } from './targets.mjs';

/** The repository root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The default working directory of run(). */
const sample = join(root, 'sample');
/** Where the recordings go. */
const outDir = join(root, 'deck', 'casts');
mkdirSync(outDir, { recursive: true });
/** True on Windows, where npx needs cmd.exe. */
const sh = process.platform === 'win32';

/**
 * Runs a command and measures it.
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ cwd?: string, env?: Record<string, string> }} [options]
 * @returns {{ out: string, err: string, ms: number, code: number | null }}
 */
function run(cmd, args, { cwd = sample, env = {} } = {}) {
	const t0 = performance.now();
	// npx is a .cmd file on Windows, which Node can only start through cmd.exe
	const viaCmd = sh && cmd === 'npx';
	let file = cmd;
	let argv = args;
	if (viaCmd) {
		file = 'cmd.exe';
		argv = ['/d', '/s', '/c', `"${[cmd, ...args].join(' ')}"`];
	}
	const r = spawnSync(file, argv, {
		cwd,
		encoding: 'utf8',
		windowsVerbatimArguments: viaCmd,
		env: { ...process.env, ...env },
		maxBuffer: 64 << 20,
	});
	return {
		out: r.stdout ?? '',
		err: r.stderr ?? '',
		ms: Math.round(performance.now() - t0),
		code: r.status,
	};
}
/**
 * Splits output into lines, without the empty one after the last line break.
 * @param {string} s
 * @returns {string[]}
 */
const lines = (s) =>
	s
		.replace(/\r/g, '')
		.split('\n')
		.filter((l, i, a) => !(i === a.length - 1 && l === ''));

/* ---------- Ghidra (manual): the same commands as `make info|strings|functions|disasm|decompile|cfg` ---------- */
if (stage()) {
	process.exit(1);
}
/** The binary every recording analyzes. */
const BIN = 'targets/easy/weakcrypt.exe';
/** The function the slides look at. */
const FN = '0x140001130'; // weak_encrypt: the address depends on the compiler (see README)
/** Our Ghidra driver. */
const ghidraJs = join(root, 'scripts', 'ghidra.mjs');
/**
 * Runs one mode of the Ghidra driver on BIN.
 * @param {string} mode
 * @param {string} [arg]
 * @returns {ReturnType<typeof run>}
 */
const ghidra = (mode, arg) => {
	const extra = [];
	if (arg) {
		extra.push(arg);
	}
	return run(process.execPath, [ghidraJs, mode, BIN, ...extra], { cwd: root });
};

/** The Ghidra install directory, as the driver prints it. */
const where = run(process.execPath, [ghidraJs, 'where'], { cwd: root });
if (where.code !== 0) {
	console.error('Ghidra is not installed. Run: make ghidra');
	process.exit(1);
}
/** The Ghidra version, read from its folder name. */
const version = basename(where.out.trim()).match(/ghidra_(?<v>[\d.]+)/)?.groups.v ?? '';
ghidra('info'); // the first run imports and analyzes the file; do it now so the recorded timings are the cached ones

/**
 * Runs `make <args>` exactly as typed on the slide and keeps what it prints. Ends the program when it fails.
 * @param {string[]} args
 * @returns {{ ms: number, lines: string[] }}
 */
function make(args) {
	const env = { ...process.env };
	// when this script itself runs under `make record`, a nested make would print "Entering directory" lines
	for (const k of ['MAKELEVEL', 'MAKEFLAGS', 'MFLAGS', 'MAKEOVERRIDES']) {
		delete env[k];
	}
	const t0 = performance.now();
	const r = spawnSync('make', args, { cwd: root, encoding: 'utf8', env, maxBuffer: 64 << 20 });
	const ms = Math.round(performance.now() - t0);
	if (r.status !== 0) {
		console.error(r.stderr || r.stdout || r.error);
		process.exit(1);
	}
	return { ms, lines: lines(r.stdout) };
}

/**
 * Records one make command as a step of a cast.
 * @param {string} label  phase name, e.g. "Disassemble"
 * @param {number} phase  stepper phase (1-6)
 * @param {...string} args  the arguments after `make`
 * @returns {import('../deck/js/types.js').CastStep}
 */
const step = (label, phase, ...args) => {
	const r = make(args);
	return {
		label,
		phase,
		cmd: `make ${args.join(' ')}`,
		ms: r.ms,
		lines: r.lines,
		trimmed: false,
	};
};
/**
 * deck/casts/manual.json
 * @type {import('../deck/js/types.js').Cast}
 */
const manual = {
	tool: `Ghidra ${version} headless`,
	recordedAt: new Date().toISOString(),
	target: 'sample/easy/weakcrypt.exe',
	steps: [
		step('Recon', 1, 'info', `T=${BIN}`),
		step('Strings', 2, 'strings', `T=${BIN}`, 'Q=s3cr3t,secret,encrypted'),
		step('Functions', 3, 'functions', `T=${BIN}`, 'Q=140001000,140001130'),
		step('Disassemble', 4, 'disasm', `T=${BIN}`, `F=${FN}`),
		step('Decompile', 5, 'decompile', `T=${BIN}`, `F=${FN}`),
	],
};

/* ---------- REA (what the agent calls): the same function, through REA's Ghidra provider ---------- */
// REA prints a ~100-line evidence report. The slide keeps these lines unchanged and puts a "⋮ N lines" marker
// wherever something was left out.
/** The start of every REA line the slide keeps. */
const REA_KEEP = [
	'evidence_id:',
	'    sha256:',
	'  name:',
	'operation:',
	'normalized_result:',
	'confidence:',
];
/**
 * Keeps the first line that starts with each prefix and replaces every gap with a "⋮ N lines" marker.
 * @param {string[]} all
 * @param {string[]} keep  the prefixes
 * @returns {string[]}
 */
function cut(all, keep) {
	const out = [];
	let skipped = 0;
	/** Writes the marker for the lines skipped so far, if any. */
	const mark = () => {
		if (skipped === 1) {
			out.push('⋮ 1 line');
		} else if (skipped > 1) {
			out.push(`⋮ ${skipped} lines`);
		}
		skipped = 0;
	};
	const left = [...keep];
	for (const l of all) {
		const k = left.findIndex((prefix) => l.startsWith(prefix));
		if (k === -1) {
			skipped++;
		} else {
			left.splice(k, 1);
			mark();
			out.push(l);
		}
	}
	mark();
	return out;
}
/** One REA call, shortened to the lines in REA_KEEP. */
const reaStep = step('Decompile', 5, 'rea-decompile', `T=${BIN}`, `F=${FN}`);
reaStep.lines = cut(reaStep.lines, REA_KEEP);
reaStep.trimmed = true;
/** The steps of the REA recording. */
const reaSteps = [reaStep];
/**
 * deck/casts/agent.json
 * @type {import('../deck/js/types.js').Cast}
 */
const reaDoc = {
	tool: 'rea-agents 7.0.0 (npx)',
	provider: `ghidra ${version}`,
	recordedAt: new Date().toISOString(),
	target: 'sample/easy/weakcrypt.exe',
	steps: reaSteps,
};

/* ---------- mini-rea (agent/): our own small MCP server, used by a client without an LLM ---------- */
/**
 * deck/casts/mini.json
 * @type {import('../deck/js/types.js').Cast}
 */
const miniDoc = {
	tool: 'mini-rea',
	provider: `ghidra ${version}`,
	recordedAt: new Date().toISOString(),
	target: 'sample/easy/weakcrypt.exe',
	steps: [step('Agent', 6, 'mini-agent')],
};

/* ---------- control-flow graph of weak_encrypt (Ghidra basic blocks, the data behind `make cfg`) ---------- */
{
	const g = JSON.parse(ghidra('cfg', FN).out);
	const graph = {
		function: 'weak_encrypt', // the name in the C source; Ghidra calls it FUN_140001130
		ghidraName: g.function,
		address: g.address,
		recordedAt: new Date().toISOString(),
		blocks: g.blocks.map((b) => ({
			...b,
			// the two instructions that implement the cipher get highlighted on the slide
			ins: b.ins.map((i) => ({ ...i, hot: /^(?:XOR EAX,ECX|ADD EAX,0x7)$/i.test(i.text) })),
		})),
	};
	writeFileSync(join(outDir, 'graph.json'), JSON.stringify(graph, null, 1));
	console.log('graph', graph.blocks.map((b) => `${b.addr}:${b.ins.length}`).join('  '));
}

writeFileSync(join(outDir, 'manual.json'), JSON.stringify(manual, null, 1));
writeFileSync(join(outDir, 'agent.json'), JSON.stringify(reaDoc, null, 1));
writeFileSync(join(outDir, 'mini.json'), JSON.stringify(miniDoc, null, 1));
for (const [n, d] of [
	['manual', manual],
	['agent', reaDoc],
	['mini', miniDoc],
]) {
	console.log(n, d.steps.map((s) => `${s.label}:${s.lines.length}L/${s.ms}ms`).join('  '));
}
