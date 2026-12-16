// Plays the agent against mini-rea without an LLM, so the demo is free and always the same (`make mini-agent`).
// Each step uses what the step before returned, as an agent would:
// string -> the function that uses it -> its code -> the key and the formula.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const BIN = 'targets/easy/weakcrypt.exe';
const CIPHERTEXT = 'targets/easy/secret.enc';

const server = join(dirname(fileURLToPath(import.meta.url)), 'mini-rea.mjs');
const client = new Client({ name: 'ask', version: '1.0.0' });
await client.connect(
	new StdioClientTransport({ command: process.execPath, args: [server], env: { ...process.env } })
);

let gap = '';
/** @param {string} name @param {Record<string, unknown>} args */
async function call(name, args) {
	const reply = await client.callTool({ name, arguments: args });
	const [{ text }] = reply.content;
	if (reply.isError) {
		throw new Error(text);
	}
	const { evidence_id, result } = JSON.parse(text);
	const lines = result.split('\n').filter((line) => line.trim());
	console.log(`${gap}> ${name} ${JSON.stringify(args)}  ${evidence_id.slice(0, 15)}...`);
	console.log(lines.join('\n'));
	gap = '\n';
	return result;
}

/** @param {string} text @param {RegExp} pattern @param {string} what */
function read(text, pattern, what) {
	const found = text.match(pattern);
	if (!found?.groups) {
		throw new Error(`no ${what} in the result`);
	}
	return found.groups;
}

try {
	const strings = await call('find_strings', { path: BIN, words: ['s3cr3t'] });
	const text = read(strings, /^(?<address>[0-9a-f]+) /, 'string address');
	const users = await call('find_users', { path: BIN, address: `0x${text.address}` });
	const user = read(users, / in \S+ @ (?<address>[0-9a-f]+)/, 'function');
	const code = await call('decompile', { path: BIN, address: `0x${user.address}` });
	const cipher = read(code, /\^ "(?<key>[^"]+)"\[.*\) \+ (?<add>\d+);/, 'XOR and add line');
	await call('try_decrypt', {
		path: CIPHERTEXT,
		key: cipher.key,
		add: Number(cipher.add),
	});
} catch (e) {
	console.error(e.message);
	process.exitCode = 1;
} finally {
	await client.close();
}
