// A Linux shell with command-line analysis tools (docker/Dockerfile), for recon and disassembly of targets/.
//
//   node scripts/shell.mjs                       interactive bash, starts in /targets
//   node scripts/shell.mjs "file easy/*"         run one command and exit
//
// targets/ is mounted read-only; /work is analysis/linux/ (ignored by git). The container has no network, no extra
// privileges and does not see solution/ or sample/.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { root, stage } from './targets.mjs';

/** The name of the Docker image. */
const IMAGE = 'aitalks-re';

/**
 * Runs docker and waits for it.
 * @param {string[]} argv
 * @param {import('node:child_process').StdioOptions} [stdio]
 * @returns {number}  its exit code; 1 when docker is not installed
 */
function docker(argv, stdio = 'inherit') {
	return spawnSync('docker', argv, { stdio }).status ?? 1;
}

if (docker(['info'], 'ignore') !== 0) {
	console.error('Docker is not running. Start Docker and try again.');
	process.exit(1);
}

// quick when nothing changed: Docker reuses its cached layers
/** The exit code of the image build. */
const build = docker(
	['build', '-q', '-t', IMAGE, join(root, 'docker')],
	['ignore', 'ignore', 'inherit']
);
if (build !== 0) {
	process.exit(build);
}

stage();
/** The folder the container sees as /work. */
const work = join(root, 'analysis', 'linux');
mkdirSync(work, { recursive: true });

/** The arguments for `docker run`. */
const args = ['run', '--rm', '--network', 'none', '--cap-drop', 'ALL'];
args.push('--security-opt', 'no-new-privileges');
args.push('--mount', `type=bind,source=${join(root, 'targets')},target=/targets,readonly`);
args.push('--mount', `type=bind,source=${work},target=/work`);
// on Linux, files written to /work must belong to you
if (process.platform === 'linux' && process.getuid && process.getgid) {
	args.push('--user', `${process.getuid()}:${process.getgid()}`);
}

/** The command to run; empty means an interactive shell. */
const command = process.argv.slice(2).join(' ');
if (command) {
	args.push(IMAGE, 'bash', '-c', command);
} else {
	args.push('-it', IMAGE);
}
process.exit(docker(args));
