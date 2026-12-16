// REA checks JAVA_HOME for a full JDK 21+, while Ghidra's own launcher also finds one on PATH. When JAVA_HOME is unset
// or points at something older (a JRE 17, say) but `javac` on PATH is a JDK 21+, use that JDK's root instead, so REA
// runs on any machine where `make ghidra-*` already does.
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** True on Windows. */
const win = process.platform === 'win32';

/**
 * Major version of a javac executable.
 * @param {string} javac  path or command name
 * @returns {number}  0 when it does not run or prints no version
 */
function javacMajor(javac) {
	const r = spawnSync(javac, ['-version'], { encoding: 'utf8' });
	const m = `${r.stdout ?? ''}${r.stderr ?? ''}`.match(/javac (?<major>\d+)/);
	if (!m) {
		return 0;
	}
	return Number(m.groups.major);
}

/**
 * Points JAVA_HOME at a JDK 21 or newer when it is unset, older or only a JRE.
 * @param {NodeJS.ProcessEnv} env  changed in place
 * @returns {void}
 */
export function useJdk21(env) {
	let javac = 'javac';
	let finder = 'which';
	if (win) {
		javac = 'javac.exe';
		finder = 'where';
	}
	const home = env.JAVA_HOME?.replace(/[\\/]+$/, '');
	if (home && existsSync(join(home, 'bin', javac)) && javacMajor(join(home, 'bin', javac)) >= 21) {
		return;
	}
	const r = spawnSync(finder, ['javac'], { encoding: 'utf8' });
	for (const line of (r.stdout ?? '').split(/\r?\n/)) {
		const p = line.trim();
		if (p && existsSync(p) && javacMajor(p) >= 21) {
			env.JAVA_HOME = dirname(dirname(realpathSync(p)));
			return;
		}
	}
}
