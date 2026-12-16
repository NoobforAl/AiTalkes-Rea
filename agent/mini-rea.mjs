// mini-rea: a reverse-engineering MCP server small enough for a slide. It copies REA's shape, not its code:
// a contract per tool, one engine (our Ghidra driver) behind them, and an evidence_id on every result.
//
//   node agent/mini-rea.mjs                         start the server (an MCP client starts it, not you)
//   make mini-agent                                 watch a client use it on weakcrypt.exe, without an LLM
//   claude mcp add mini-rea -- node agent/mini-rea.mjs      give it to Claude Code
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';

/** execFile as a promise. */
const run = promisify(execFile);
/** The repository root. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The Ghidra driver behind every tool but try_decrypt. */
const driver = join(root, 'scripts', 'ghidra.mjs');

/* ---------- the engine: the same Ghidra driver `make decompile` uses ---------- */
/**
 * Asks Ghidra one question and returns what it prints.
 * @param {string} mode  "strings", "xrefs" or "decompile"
 * @param {string} file
 * @param {string} arg  words, or an address
 * @returns {Promise<string>}
 */
async function ghidra(mode, file, arg) {
	const { stdout } = await run(process.execPath, [driver, mode, file, arg], { cwd: root });
	return stdout.replace(/\r/g, '').trim();
}

/** The agent chooses the path, so the server decides what it may read: files in targets/ and nothing else.
 *  Check the path lexically first (a UNC or other-drive path never reaches the filesystem, so it can't
 *  trigger an outbound SMB connect), then resolve symlinks and check again.
 * @param {string} path  relative to the repository root
 * @returns {string}  the real path; throws when it is outside targets/
 */
function target(path) {
	const base = join(root, 'targets');
	const wanted = resolve(root, path);
	if (wanted !== base && !wanted.startsWith(base + sep)) {
		throw new Error('only files in targets/ may be analyzed');
	}
	const file = realpathSync(wanted);
	if (!file.startsWith(realpathSync(base) + sep)) {
		throw new Error('only files in targets/ may be analyzed');
	}
	return file;
}

/* ---------- evidence: what ran, on which bytes, and what came back; the id is a hash of all three ---------- */
/**
 * Wraps a result so that a claim about it can be checked later.
 * @param {string} operation  the tool that ran
 * @param {string} file  the file it ran on
 * @param {Record<string, unknown>} parameters
 * @param {string} result
 * @returns {Promise<{ content: { type: 'text', text: string }[] }>}
 */
async function evidence(operation, file, parameters, result) {
	const sha256 = createHash('sha256')
		.update(await readFile(file))
		.digest('hex');
	const record = { operation, sha256, parameters, result };
	const id = createHash('sha256').update(JSON.stringify(record)).digest('hex');
	const text = JSON.stringify({ evidence_id: `ev_${id}`, ...record }, null, 2);
	return { content: [{ type: 'text', text }] };
}

/* ---------- the tools ---------- */
/** The MCP server; each registerTool below adds one tool to it. */
const server = new McpServer({ name: 'mini-rea', version: '1.0.0' });

server.registerTool(
	'find_strings',
	{
		description: 'List the strings in a C/C++ binary that contain one of the words.',
		inputSchema: z.object({ path: z.string(), words: z.array(z.string().regex(/^\w+$/)).min(1) }),
	},
	async ({ path, words }) => {
		const file = target(path);
		const result = await ghidra('strings', file, words.join(','));
		return evidence('find_strings', file, { words }, result);
	}
);

server.registerTool(
	'find_users',
	{
		description: 'List the functions that use an address, such as the address of a string.',
		inputSchema: z.object({ path: z.string(), address: z.string().regex(/^0x[0-9a-f]+$/i) }),
	},
	async ({ path, address }) => {
		const file = target(path);
		const result = await ghidra('xrefs', file, address);
		return evidence('find_users', file, { address }, result);
	}
);

server.registerTool(
	'decompile',
	{
		description: 'Decompile one function of a C/C++ binary to pseudo-C.',
		inputSchema: z.object({ path: z.string(), address: z.string().regex(/^0x[0-9a-f]+$/i) }),
	},
	async ({ path, address }) => {
		const file = target(path);
		const result = await ghidra('decompile', file, address);
		return evidence('decompile', file, { address }, result);
	}
);

// The special tool: it lets the agent test its own theory about this family of ciphers.
server.registerTool(
	'try_decrypt',
	{
		description: 'Test a theory: plain = (cipher - add) XOR key[i % key length].',
		inputSchema: z.object({
			path: z.string(),
			key: z.string().min(1),
			add: z.number().int().min(0).max(255),
		}),
	},
	async ({ path, key, add }) => {
		const file = target(path);
		const k = Buffer.from(key, 'latin1');
		const plain = (await readFile(file)).map((c, i) => (c - add) ^ k[i % k.length]);
		return evidence('try_decrypt', file, { key, add }, Buffer.from(plain).toString('latin1'));
	}
);

await server.connect(new StdioServerTransport());
