/* Run-time switches and the fixed text the slides replay. */

/** The switches in the page address. */
const params = new URLSearchParams(location.search);

/** Debug (`?end`): render every animation at its final frame. */
export const JUMP_END = params.has('end');

/** No animation: print to PDF, `?static`, or a reduced-motion preference. */
export const STATIC =
	params.has('print-pdf') ||
	params.has('static') ||
	matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The first command on the recon slide, as deck/casts/manual.json records it. */
export const CMD_INFO = 'make info T=targets/easy/weakcrypt.exe';
/** The second command on the recon slide. */
export const CMD_STRINGS = 'make strings T=targets/easy/weakcrypt.exe Q=s3cr3t,secret,encrypted';
/** The command the agent slide types. */
export const CMD_REA = 'make rea-decompile T=targets/easy/weakcrypt.exe F=0x140001130';

/** The 6 phases of the analysis, shown in the progress stepper. */
export const PHASES = ['Recon', 'Strings', 'Functions', 'Disassemble', 'Algorithm', 'Key'];
