// Runs REA (https://github.com/morluto/rea, published on npm as rea-agents; guide: https://rea.tools/get-started/) on this machine with Ghidra as its analysis engine. No Docker.
//
//   node scripts/rea.mjs                  start the MCP server (this is what .mcp.json runs for Claude Code)
//   node scripts/rea.mjs doctor           check that REA can use the Ghidra from `make ghidra`
//   node scripts/rea.mjs setup            REA's own setup: adds the MCP connection and the REA investigation skill
//                                         to the coding agents you pick (it shows a plan and asks first)
//   node scripts/rea.mjs <any rea command> e.g. decompile targets/easy/weakcrypt.exe 0x140001130 --provider ghidra --json
//
// REA drives Ghidra when GHIDRA_INSTALL_DIR is set, so it is pointed at the copy `make ghidra` installed.
// REA 7.0.0 needs Ghidra 12.2 or newer (12.x), which is why scripts/ghidra.mjs installs 12.2.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useJdk21 } from './jdk.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
useJdk21(env);
if (!env.GHIDRA_INSTALL_DIR) {
	const w = spawnSync(process.execPath, [join(root, 'scripts', 'ghidra.mjs'), 'where'], {
		encoding: 'utf8',
	});
	if (w.status === 0) {
		env.GHIDRA_INSTALL_DIR = w.stdout.trim();
	}
}
const args = process.argv.slice(2);

/** REA 7.0.0, or 6.8.0 while the installed Ghidra is older than 12.2 (REA 7 refuses it). REA_VERSION overrides. */
function reaVersion() {
	if (process.env.REA_VERSION) {
		return process.env.REA_VERSION;
	}
	let properties = '';
	try {
		properties = readFileSync(
			join(env.GHIDRA_INSTALL_DIR ?? '', 'Ghidra', 'application.properties'),
			'utf8'
		);
	} catch {
		return '7.0.0'; // no Ghidra found: REA itself explains what is missing
	}
	const v = properties.match(/^application\.version=(?<major>\d+)\.(?<minor>\d+)/m)?.groups;
	if (v && (Number(v.major) < 12 || (Number(v.major) === 12 && Number(v.minor) < 2))) {
		// stderr, because stdout carries the MCP messages
		console.error(
			`Ghidra ${v.major}.${v.minor} is too old for REA 7.0.0; using REA 6.8.0 (make ghidra installs 12.2)`
		);
		return '6.8.0';
	}
	return '7.0.0';
}
const rea = ['-y', `rea-agents@${reaVersion()}`, ...args];
if (args.length === 0) {
	rea.push('mcp');
}
const quote = (a) => {
	if (/[\s"&|<>^]/.test(a)) {
		return `"${a}"`;
	}
	return a;
};
let child;
if (process.platform === 'win32') {
	// npx is a .cmd file on Windows, which Node can only start through cmd.exe
	child = spawn('cmd.exe', ['/d', '/s', '/c', `"npx ${rea.map(quote).join(' ')}"`], {
		cwd: root,
		env,
		stdio: 'inherit',
		windowsVerbatimArguments: true,
	});
} else {
	child = spawn('npx', rea, { cwd: root, env, stdio: 'inherit' });
}
child.on('exit', (code) => process.exit(code ?? 1));
