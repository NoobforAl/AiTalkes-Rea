/* Tiny syntax highlighter for the slides: C, JavaScript/TypeScript, Java and x86 assembly (Intel syntax, as Ghidra prints it).
   Emits <span class="tk-*"> tokens; colors live in css/02-components.css. */

/** @type {Record<string, string>} */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

/** HTML-escapes text.
 * @param {string} t */
export const esc = (t) => t.replace(/[&<>]/g, (c) => ESC[c]);

/**
 * Text as one colored token.
 * @param {string} cls  token class, without the "tk-" prefix
 * @param {string} t
 * @returns {string}
 */
const span = (cls, t) => `<span class="tk-${cls}">${esc(t)}</span>`;

/** Scanner state: `mn` is set once an asm line's mnemonic has been seen. @typedef {{ mn?: boolean }} ScanState */
/** Picks a class from the match, the whole text, where the match ends, and the state.
 * @typedef {(match: string, text: string, end: number, state: ScanState) => string | null} ClassFn */
/** A sticky regex and the token class it produces (or a function that picks one). @typedef {[RegExp, string | ClassFn]} Rule */

/** Turns text into escaped HTML with <span class="tk-*"> tokens; text no rule matches stays plain.
 * @param {string} text
 * @param {Rule[]} rules
 * @param {ScanState} [state]
 * @returns {string} */
function scan(text, rules, state = {}) {
	let out = '';
	let i = 0;
	while (i < text.length) {
		let hit = false;
		for (const [re, cls] of rules) {
			re.lastIndex = i;
			const m = re.exec(text);
			if (!m?.[0]) {
				continue;
			}
			/** @type {string | null} */
			let c = null;
			if (typeof cls === 'string') {
				c = cls;
			} else {
				c = cls(m[0], text, i + m[0].length, state);
			}
			if (c) {
				out += span(c, m[0]);
			} else {
				out += esc(m[0]);
			}
			i += m[0].length;
			hit = true;
			break;
		}
		if (!hit) {
			out += esc(text[i++]);
		}
	}
	return out;
}

/* ---------- C ---------- */
/** C keywords. */
const C_KW = new Set([
	'if',
	'else',
	'for',
	'while',
	'do',
	'return',
	'break',
	'continue',
	'switch',
	'case',
	'sizeof',
	'default', // the Java of REA's bridge is colored as C
	'throw',
	'new',
	'static',
	'const',
	'struct',
	'typedef',
	'unsigned',
	'signed',
]);
/** C types, including the ones the samples define. */
const C_TYPES = new Set([
	'int',
	'char',
	'void',
	'long',
	'short',
	'size_t',
	'FILE',
	'u8',
	'uint8_t',
	'uint32_t',
	'uint64_t',
]);
/** JavaScript, TypeScript and Java keywords that appear on the slides. */
const JS_KW = new Set([
	'as',
	'async',
	'await',
	'case',
	'const',
	'default',
	'export',
	'for',
	'function',
	'if',
	'import',
	'new',
	'return',
	'switch',
	'throw',
]);
/** The rules C, JavaScript and Java share; only the keyword and type lists differ.
 * @param {Set<string>} keywords
 * @param {Set<string>} types
 * @returns {Rule[]} */
const cLikeRules = (keywords, types) => [
	[/\/\/.*/y, 'comment'],
	[/#\s*(?:define|include|ifdef|ifndef|if|else|endif)\b/y, 'kw'],
	[/"(?:\\.|[^"\\])*"/y, 'str'],
	[/'(?:\\.|[^'\\])*'/y, 'str'],
	[/`(?:\\.|[^`\\])*`/y, 'str'],
	[/\b(?:0x[0-9a-fA-F]+|\d+)\b/y, 'num'],
	[
		/[A-Za-z_]\w*/y,
		(w, text, end) => {
			if (keywords.has(w)) {
				return 'kw';
			}
			if (types.has(w)) {
				return 'type';
			}
			if (/^\s*\(/.test(text.slice(end))) {
				return 'fn';
			}
			if (/^[A-Z][A-Z0-9_]+$/.test(w)) {
				return 'const';
			}
			return null;
		},
	],
	[/[-+*/%&|^~!=<>?:]+/y, 'op'],
];
/** The rules for C. */
const C_RULES = cLikeRules(C_KW, C_TYPES);
/** The rules for JavaScript, TypeScript and Java. */
const JS_RULES = cLikeRules(JS_KW, new Set());
/** JavaScript, TypeScript or Java source to highlighted HTML.
 * @param {string} text */
export const hlJs = (text) => scan(text, JS_RULES);
/** C source to highlighted HTML.
 * @param {string} text */
export const hlC = (text) => scan(text, C_RULES);

/* ---------- assembly ---------- */
/** x86-64 register names. */
const REG =
	/^(?:[re]?(?:[abcd]x|si|di|bp|sp|ip)|[abcd][lh]|[sd]il|[sb]pl|r(?:8|9|1[0-5])[dwb]?|xmm\d+)$/i;
/** Operand sizes, as in `qword ptr`. */
const SIZE = new Set(['byte', 'word', 'dword', 'qword', 'xmmword', 'ptr']);
/** Instructions that change the control flow. */
const FLOW = /^(?:j\w+|call|ret|retn|leave|loop\w*)$/i;
/** @type {Rule[]} */
const ASM_RULES = [
	[/[;#].*/y, 'comment'],
	[/\b0x[0-9a-fA-F]{6,}\b/y, 'addr'],
	[/\$-?(?:0x[0-9a-fA-F]+|\d+)/y, 'num'],
	[/\b(?:0x[0-9a-fA-F]+|\d+)\b/y, 'num'],
	[/\b(?:FUN_|DAT_|LAB_|PTR_|local_|param_)\w*/y, 'sym'],
	[
		/%?[A-Za-z_][\w.]*/y,
		(w, _t, _e, st) => {
			if (w[0] === '%') {
				return 'reg';
			}
			if (SIZE.has(w.toLowerCase())) {
				return 'type';
			}
			if (REG.test(w)) {
				return 'reg';
			}
			if (!st.mn) {
				st.mn = true;
				if (FLOW.test(w)) {
					return 'flow';
				}
				return 'mn';
			}
			return null;
		},
	],
	[/[-+*]+/y, 'op'],
];
/** Assembly to highlighted HTML. Pass the same `state` across calls to continue one line.
 * @param {string} text
 * @param {ScanState} [state] */
export const hlAsm = (text, state = { mn: false }) => scan(text, ASM_RULES, state);

/** One line of disassembly as `make disasm` prints it: `0x1400011eb  XOR EAX,ECX`. */
const ASM_LINE = /^(?<pad>\s*)(?<addr>0x[0-9a-f]{6,})(?<gap>\s+)(?<ins>.*)$/i;
/**
 * A line of disassembly to highlighted HTML. Anything else (headers, hashes) stays plain.
 * @param {string} line
 * @returns {string}
 */
export function hlAsmLine(line) {
	const m = line.match(ASM_LINE);
	if (m?.groups) {
		const { pad, addr, gap, ins } = m.groups;
		return esc(pad) + span('addr', addr) + esc(gap) + hlAsm(ins);
	}
	if (/^\s*;/.test(line)) {
		return span('comment', line);
	}
	return esc(line);
}

/* ---------- command output (make info / strings / functions, mini-rea, xrefs) ---------- */
/** A match that starts a line, or follows only spaces.
 * @param {string} m
 * @param {string} text
 * @param {number} end */
const atLineStart = (m, text, end) => !text.slice(0, end - m.length).trim();
/** @type {Rule[]} */
const LOG_RULES = [
	[/[;#] .*/y, (m, text, end) => (atLineStart(m, text, end) && 'comment') || null], // "; references to …", "# 69 functions"
	[/> [a-z_]+/y, (m, text, end) => (atLineStart(m, text, end) && 'flow') || null], // a mini-rea tool call
	[/ev_[0-9a-f]+(?:\.\.\.|…)?/y, 'type'], // REA / mini-rea evidence id
	[/"(?:[^"\\]|\\.)*"/y, 'str'],
	[/\b(?:FUN|LAB|DAT)_[0-9a-fA-F]+\b|\bfcn\.[0-9a-f]+\b/y, 'fn'],
	[/\[?\b(?:[A-Z]+_)?(?:DATA|CALL|JUMP|READ|WRITE)\b\]?/y, 'kw'], // reference kinds
	[/\b0x[0-9a-fA-F]{6,}\b/y, 'addr'],
	[/\b[0-9a-f]{8,16}\b/y, 'addr'], // Ghidra prints addresses without the 0x prefix
	[/\b(?:0x[0-9a-fA-F]+|\d+)\b/y, 'num'],
];
/** Command output to highlighted HTML.
 * @param {string} text */
export const hlLog = (text) => scan(text, LOG_RULES);

/* ---------- a typed shell command ---------- */
/** @type {Rule[]} */
const CMD_RULES = [
	[/#.*/y, 'comment'],
	[/^[\w.-]+/y, 'kw'], // the program: make, npx, claude, export …
	[/"(?:[^"\\]|\\.)*"|'[^']*'/y, 'str'],
	[/(?<=\s)--?[\w-]+/y, 'type'], // flags
	[/\b[A-Z][A-Z_]*(?==)/y, 'const'], // T=, F=, GHIDRA_INSTALL_DIR=
	[/\$\w+/y, 'const'],
	[
		/(?<=\s)[a-z][\w-]*(?=\s|$)/y,
		(m, text, end) =>
			(text
				.slice(0, end - m.length)
				.trim()
				.split(/\s+/).length === 1 &&
				'fn') ||
			null,
	], // make target / subcommand
	[/[\w./-]*\/[\w./-]*/y, 'sym'], // paths
	[/\b0x[0-9a-fA-F]+\b|\b\d+\b/y, 'num'],
];
/** A shell command (without the prompt) to highlighted HTML.
 * @param {string} text */
export const hlCmd = (text) => scan(text, CMD_RULES);

/**
 * Highlights an element's text in place; existing child markup (<b>, <span class="hl">) is kept.
 * @param {HTMLElement} el
 * @param {string} lang  "asm", "log", "js", or anything else for C
 * @returns {void}
 */
export function highlightDOM(el, lang) {
	/** @type {ScanState} */
	const state = { mn: false };
	/** @type {Text[]} */
	const nodes = [];
	const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const text = /** @type {Text} */ (n);
		if (!text.data.trim()) {
			continue;
		}
		if (lang === 'log' && text.parentElement?.closest('.k, .p, span[style], [class*="tk-"]')) {
			continue; // prompts, call-outs, styled comments and text colored already keep their style
		}
		nodes.push(text);
	}
	for (const n of nodes) {
		state.mn = false; // every asm text node (one .ln line) starts with a mnemonic
		const tpl = document.createElement('template');
		if (lang === 'asm') {
			tpl.innerHTML = hlAsm(n.data, state);
		} else if (lang === 'log') {
			tpl.innerHTML = hlLog(n.data);
		} else if (lang === 'js') {
			tpl.innerHTML = hlJs(n.data);
		} else {
			tpl.innerHTML = hlC(n.data);
		}
		n.replaceWith(tpl.content);
	}
}
