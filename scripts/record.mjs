// Records REAL runs of Ghidra (headless) and REA against the weakcrypt sample and writes deck/casts/*.json.
// Usage: node scripts/record.mjs   (needs Ghidra from `make ghidra`, a JDK and npx; REA uses the same Ghidra)
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useJdk21 } from './jdk.mjs';
import { stage } from './targets.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sample = join(root, 'sample');
const outDir = join(root, 'deck', 'casts');
mkdirSync(outDir, { recursive: true });
const sh = process.platform === 'win32';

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
const lines = (s) =>
	s
		.replace(/\r/g, '')
		.split('\n')
		.filter((l, i, a) => !(i === a.length - 1 && l === ''));

/* ---------- Ghidra (manual): the same commands as `make info|strings|functions|disasm|decompile|cfg` ---------- */
if (stage()) {
	process.exit(1);
}
const BIN = 'targets/easy/weakcrypt.exe';
const FN = '0x140001130'; // weak_encrypt: the address depends on the compiler (see README)
const ghidraJs = join(root, 'scripts', 'ghidra.mjs');
const ghidra = (mode, arg) => {
	const extra = [];
	if (arg) {
		extra.push(arg);
	}
	return run(process.execPath, [ghidraJs, mode, BIN, ...extra], { cwd: root });
};

const where = run(process.execPath, [ghidraJs, 'where'], { cwd: root });
if (where.code !== 0) {
	console.error('Ghidra is not installed. Run: make ghidra');
	process.exit(1);
}
const version = basename(where.out.trim()).match(/ghidra_(?<v>[\d.]+)/)?.groups.v ?? '';
ghidra('info'); // the first run imports and analyzes the file; do it now so the recorded timings are the cached ones

const step = (label, phase, make, mode, arg, shape = (l) => l) => {
	const r = ghidra(mode, arg);
	if (r.code !== 0) {
		console.error(r.err || r.out);
		process.exit(1);
	}
	const all = lines(r.out);
	const kept = shape(all);
	// dropping blank lines is not "trimming" the output
	const trimmed = kept.length !== all.filter((l) => l.trim() !== '').length;
	return { label, phase, cmd: `make ${make}`, ms: r.ms, lines: kept, trimmed };
};
const manual = {
	tool: `Ghidra ${version} headless`,
	recordedAt: new Date().toISOString(),
	target: 'sample/easy/weakcrypt.exe',
	steps: [
		step('Recon', 1, `info T=${BIN}`, 'info', '', (l) =>
			l.filter((x) => /^(?:format|language|bits|endian|entry point)\s/.test(x))
		),
		step(
			'Strings',
			2,
			`strings T=${BIN} Q=s3cr3t,secret,encrypted`,
			'strings',
			's3cr3t,secret,encrypted'
		),
		step(
			'Functions',
			3,
			`functions T=${BIN} Q=140001000,140001130`,
			'functions',
			'140001000,140001130'
		),
		// the full listing is ~30 lines; keep the cipher core for the slide and say so
		step('Disassemble', 4, `disasm T=${BIN} F=${FN}`, 'disasm', FN, (l) => {
			const a = l.findIndex((x) => /\bDIV\b/.test(x));
			const b = l.findIndex((x) => /\bADD EAX,0x7\b/.test(x));
			return l.slice(a, b + 1);
		}),
		// Ghidra's decompiler turns the whole loop into one line of C
		step('Decompile', 5, `decompile T=${BIN} F=${FN}`, 'decompile', FN, (l) =>
			l.filter((x) => x.trim() !== '')
		),
	],
};

/* ---------- REA (what the agent calls): the same function, through REA's Ghidra provider ---------- */
const reaSteps = [];
const reaEnv = { ...process.env, GHIDRA_INSTALL_DIR: where.out.trim() };
useJdk21(reaEnv);
{
	const r = run(
		'npx',
		['-y', 'rea-agents@6.8.0', 'decompile', BIN, FN, '--provider', 'ghidra', '--json'],
		{
			cwd: root,
			env: reaEnv,
		}
	);
	if (r.code !== 0) {
		console.error(r.err || r.out);
		process.exit(1);
	}
	const ev = JSON.parse(r.out);
	const code = lines(ev.normalized_result).filter((l) => l.trim() !== '');
	reaSteps.push({
		label: 'Decompile',
		phase: 5,
		cmd: `make rea-decompile T=${BIN} F=${FN}`,
		ms: r.ms,
		lines: [
			`evidence_id: ${ev.evidence_id.slice(0, 19)}…`,
			`provider:    ${ev.provider.id} ${ev.provider.version}`,
			`sha256:      ${ev.subject.digest.sha256.slice(0, 8)}…${ev.subject.digest.sha256.slice(-6)}`,
			`operation:   ${ev.operation}`,
			...code,
		],
		// REA prints a long evidence report; the slide keeps its header fields and the pseudo-code
		trimmed: true,
	});
}
const reaDoc = {
	tool: 'rea-agents 6.8.0 (npx)',
	provider: `ghidra ${version}`,
	recordedAt: new Date().toISOString(),
	target: 'sample/easy/weakcrypt.exe',
	steps: reaSteps,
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
for (const [n, d] of [
	['manual', manual],
	['agent', reaDoc],
]) {
	console.log(n, d.steps.map((s) => `${s.label}:${s.lines.length}L/${s.ms}ms`).join('  '));
}
