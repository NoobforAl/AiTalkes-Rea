// Runs every reverse-engineering prompt in prompts/*.md through Claude Code (headless; the agent uses only the REA MCP server
// that REA's own setup registered, with Ghidra as its engine) and grades the answer against the plaintext and the algorithm keywords we know.
//
//   node scripts/test-prompts.mjs                 run every prompt (costs tokens: one agent session per prompt)
//   node scripts/test-prompts.mjs --dry           no agent: check that prompts, targets and answer keys are consistent
//   node scripts/test-prompts.mjs --only easy,hard-go
//   options: --budget <usd per prompt, default 5>   --timeout <minutes per prompt, default 30>
//
// Results: test-results/<prompt>.md (agent answer) and test-results/summary.md. Exit code 1 if any prompt fails.
// The grader reads sample/**/secret.txt on the host; the agent is told not to and is denied Read access to sample/ and solution/.
// Needs Ghidra (make ghidra) and the built samples (they are committed; make hard-all rebuilds them on Linux).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, stage, TARGETS } from './targets.mjs';

/** The prompts to test. */
const promptsDir = join(root, 'prompts');
/** Where the answers and the summary go. */
const outDir = join(root, 'test-results');

/* ---------- answer keys: what a correct run must contain ---------- */
/**
 * The answer key of one prompt. `plain`: the file with the plaintext the agent must recover. `must`: facts the answer has
 * to mention, each with the pattern that finds it.
 * @typedef {{ plain?: string, must: Record<string, RegExp> }} Spec
 */
/** @type {Record<string, Spec>} */
const SPECS = {
	easy: {
		plain: 'sample/easy/secret.txt',
		must: { 'repeating-key XOR': /xor/i, 'key S3cr3t!': /S3cr3t!/, '+7': /\+\s?7|add\s+7|0x7\b/i },
	},
	hard: { plain: 'sample/hard/secret.txt', must: { 'FNV-1a': /fnv/i, 'xorshift64*': /xorshift/i } },
	'easy-todo': {
		// no ciphertext here: the answer is the database schema and the two bugs
		must: {
			'tasks table': /tasks/i,
			'tags table': /tags/i,
			'created_at column': /created_at/i,
			'foreign key to tasks': /references\s+tasks|foreign key|on delete cascade/i,
			'SQL injection': /sql.?injection|injectable|unsanitiz|unsanitis|string.?format|snprintf/i,
			'buffer overflow': /strcpy|overflow|64.?byte|stack/i,
		},
	},
	'hard-go': {
		plain: 'sample/hard-go/secret.txt',
		must: { 'SHA-256 KDF': /sha-?256/i, Feistel: /feistel/i },
	},
	'hard-rust': {
		plain: 'sample/hard-rust/secret.txt',
		must: { ChaCha: /chacha/i, 'modified constants': /murmur|1b873593|0x1b87/i },
	},
};

/* ---------- args ---------- */
/** The command-line arguments. */
const argv = process.argv.slice(2);
/**
 * Is --name on the command line?
 * @param {string} n
 * @returns {boolean}
 */
const flag = (n) => argv.includes(`--${n}`);
/**
 * The value after --name, or the default.
 * @template D
 * @param {string} n
 * @param {D} [d]
 * @returns {string | D | undefined}
 */
const opt = (n, d) => {
	if (argv.includes(`--${n}`)) {
		return argv[argv.indexOf(`--${n}`) + 1];
	}
	return d;
};
/** Only check the prompts, run no agent. */
const dry = flag('dry');
/**
 * The prompts picked with --only; null means all of them.
 * @type {string[] | null}
 */
let only = null;
if (opt('only', '')) {
	only = opt('only')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
}
/** Most an agent may spend on one prompt, in US dollars. */
const budget = Number(opt('budget', process.env.BUDGET || 5));
/** Most time an agent gets for one prompt, in minutes. */
const timeoutMin = Number(opt('timeout', process.env.TIMEOUT || 30));

/* ---------- helpers ---------- */
/**
 * Runs a command in the repository root and returns its output as text.
 * @param {string} cmd
 * @param {string[]} args
 * @param {Partial<import('node:child_process').SpawnSyncOptionsWithStringEncoding>} [o]
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
const run = (cmd, args, o = {}) =>
	spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, ...o });
/**
 * Makes texts comparable: every run of white space becomes one space.
 * @param {string} s
 * @returns {string}
 */
const norm = (s) => s.replace(/\s+/g, ' ').trim();
/**
 * The prompt inside a Markdown file: its first ```text block.
 * @param {string} md
 * @returns {string | null}
 */
const promptText = (md) => {
	const m = md.match(/```text\r?\n(?<body>[\s\S]*?)\r?\n```/);
	return m?.groups.body ?? null;
};

/* ---------- discover ---------- */
/** The selected prompts, by file name without .md. */
const ids = readdirSync(promptsDir)
	.filter((f) => f.endsWith('.md'))
	.map((f) => f.slice(0, -3))
	.filter((id) => !only || only.includes(id))
	.sort();
if (ids.length === 0) {
	console.error('no prompts selected');
	process.exit(1);
}

/* ---------- checks that need no agent ---------- */
/**
 * Inconsistencies that make a run pointless.
 * @type {string[]}
 */
const problems = [];
/**
 * Tools that are missing on this machine.
 * @type {string[]}
 */
const warn = [];
/** Each prompt with its text, its answer key and the targets it names. */
const plans = ids.map((id) => {
	const md = readFileSync(join(promptsDir, `${id}.md`), 'utf8');
	const text = promptText(md);
	const spec = SPECS[id];
	/** @type {string[]} */
	let paths = [];
	if (text) {
		const found = (text.match(/targets\/[\w./-]+/g) || []).map((p) => p.replace(/[.,;:]+$/, ''));
		paths = [...new Set(found)];
	}
	const bad = [];
	if (!text) {
		bad.push('no ```text block with the prompt');
	}
	if (!spec) {
		bad.push('no answer key in SPECS (scripts/test-prompts.mjs)');
	}
	for (const p of paths) {
		if (!TARGETS[p]) {
			bad.push(`${p} is not listed in TARGETS (scripts/targets.mjs)`);
		} else if (!existsSync(join(root, TARGETS[p]))) {
			bad.push(`${TARGETS[p]} does not exist (make hard-all on Linux rebuilds it)`);
		}
	}
	if (spec?.plain && !existsSync(join(root, spec.plain))) {
		bad.push(`${spec.plain} (plaintext for grading) is missing`);
	}
	for (const b of bad) {
		problems.push(`${id}: ${b}`);
	}
	return { id, text, spec, paths };
});

/** Is Claude Code installed? */
const claudeVersion = run('claude', ['--version']);
if (claudeVersion.error || claudeVersion.status !== 0) {
	warn.push('`claude` CLI not found on PATH');
}
/** Is REA registered with Claude Code (npx rea-agents setup, or make rea-setup)? */
const reaMcp = run('claude', ['mcp', 'get', 'rea']);
if (reaMcp.error || reaMcp.status !== 0) {
	warn.push('REA is not registered with Claude Code (run make rea-setup, or npx rea-agents setup)');
}
/** Is Ghidra installed? */
const ghidra = run(process.execPath, [join(root, 'scripts', 'ghidra.mjs'), 'where']);
if (ghidra.status !== 0) {
	warn.push('Ghidra is not installed (run make ghidra)');
}
/** Is there a JDK? */
const javac = run('javac', ['-version']);
if (javac.error || javac.status !== 0) {
	warn.push('no JDK on PATH (Ghidra needs JDK 21 or newer)');
}

console.log(`prompts: ${ids.join(', ')}`);
for (const w of warn) {
	console.log(`warning: ${w}`);
}
for (const p of problems) {
	console.log(`problem: ${p}`);
}

if (dry) {
	for (const p of plans) {
		console.log(`  ${p.id.padEnd(10)} targets: ${p.paths.join(', ') || '-'}`);
	}
	if (problems.length > 0) {
		console.log(`\nDRY RUN FAILED (${problems.length} problem(s))`);
		process.exit(1);
	}
	console.log('\nDRY RUN OK: every prompt has targets that exist and an answer key');
	process.exit(0);
}
if (problems.length > 0 || warn.length > 0) {
	console.error('\nfix the problems above first (or use --dry to only check consistency)');
	process.exit(1);
}

/* ---------- run every prompt headless ---------- */
if (stage()) {
	process.exit(1); // copy the binaries and ciphertext to targets/
}
mkdirSync(outDir, { recursive: true });
mkdirSync(join(root, 'analysis'), { recursive: true }); // where the prompts ask the agent to save its scripts
/**
 * The grade of each prompt.
 * @type {{ id: string, secs: number, ok: boolean, fails: string[] }[]}
 */
const results = [];
for (const p of plans) {
	console.log(`\n=== ${p.id} (budget $${budget}, timeout ${timeoutMin} min) ===`);
	const t0 = Date.now();
	const r = run(
		'claude',
		[
			'-p', // REA comes from the agent's own config, as REA's setup wrote it
			'--permission-mode',
			'acceptEdits',
			'--allowedTools',
			'mcp__rea',
			'Write',
			'Edit',
			'Bash(python:*)',
			'Bash(python3:*)',
			'--disallowedTools',
			'Read(./sample/**)',
			'Read(./solution/**)',
			'Read(./prompts/**)',
			'--max-budget-usd',
			String(budget),
			'--output-format',
			'text',
		],
		{ input: p.text, timeout: timeoutMin * 60_000, killSignal: 'SIGKILL' }
	);
	const secs = Math.round((Date.now() - t0) / 1000);
	const answer = (r.stdout || '').trim();
	let stderrNote = '';
	if (r.stderr) {
		stderrNote = `\n---\nstderr:\n${r.stderr}\n`;
	}
	writeFileSync(
		join(outDir, `${p.id}.md`),
		`# ${p.id} (${secs}s, exit ${r.status})\n\n${answer}\n${stderrNote}`
	);

	const fails = [];
	if (r.error) {
		let why = r.error.message;
		if (r.error.code === 'ETIMEDOUT') {
			why = `timed out after ${timeoutMin} min`;
		}
		fails.push(`could not run claude: ${why}`);
	} else if (r.status !== 0) {
		fails.push(`claude exited with ${r.status}`);
	}
	let plain = '';
	if (p.spec.plain) {
		plain = norm(readFileSync(join(root, p.spec.plain), 'utf8'));
	}
	if (plain && !norm(answer).includes(plain)) {
		fails.push(`plaintext not recovered (expected: "${plain.slice(0, 40)}...")`);
	}
	for (const [what, re] of Object.entries(p.spec.must)) {
		if (!re.test(answer)) {
			fails.push(`answer does not mention ${what}`);
		}
	}
	results.push({ id: p.id, secs, ok: fails.length === 0, fails });
	if (fails.length > 0) {
		console.log(`FAIL ${p.id}: ${fails.join('; ')}`);
	} else {
		console.log(`PASS ${p.id} (${secs}s)`);
	}
}

/* ---------- summary ---------- */
/** The lines of test-results/summary.md. */
const lines = [
	'# Prompt test summary',
	'',
	`Run: ${new Date().toISOString()} | budget $${budget}/prompt`,
	'',
	'| prompt | result | time | notes |',
	'|---|---|---|---|',
];
for (const r of results) {
	let verdict = 'FAIL';
	if (r.ok) {
		verdict = 'PASS';
	}
	lines.push(
		`| ${r.id} | ${verdict} | ${r.secs}s | ${r.fails.join('; ') || 'every key fact recovered'} |`
	);
}
writeFileSync(join(outDir, 'summary.md'), `${lines.join('\n')}\n`);
console.log(
	`\n${results.filter((r) => r.ok).length}/${results.length} prompts passed. Details: test-results/summary.md`
);
if (!results.every((r) => r.ok)) {
	process.exit(1);
}
process.exit(0);
