/* Recorded sessions (deck/casts/*.json, written by scripts/record.mjs) and the control-flow graph. */

import { addClass, must } from './dom.js';
import { renderGraph } from './graph.js';
import { esc, hlAsmLine, hlC, hlLog } from './highlight.js';

/** @typedef {import('./types.js').Cast} Cast */
/** @typedef {import('./types.js').CastStep} CastStep */
/** @typedef {import('./types.js').GraphData} GraphData */
/** @typedef {import('./types.js').RenderedGraph} RenderedGraph */

/**
 * Every file that was asked for, so each one is loaded once.
 * @type {Record<string, Promise<unknown>>}
 */
const cache = {};

/**
 * Loads a file from casts/, once.
 * @param {string} name  file name in casts/, without ".json"
 * @returns {Promise<unknown>}
 */
export function loadJson(name) {
	if (!cache[name]) {
		cache[name] = fetch(`casts/${name}.json`).then((r) => r.json());
	}
	return cache[name];
}

/**
 * Loads a recorded session.
 * @param {string} name  "manual", "agent" or "mini"
 * @returns {Promise<Cast>}
 */
export const loadCast = (name) => /** @type {Promise<Cast>} */ (loadJson(name));

/**
 * Draws the control-flow graph (casts/graph.json). Call it when the slide is shown, because the blocks are measured.
 * @param {HTMLElement} s  the graph slide
 * @returns {Promise<RenderedGraph>}
 */
export const drawGraph = (s) =>
	/** @type {Promise<GraphData>} */ (loadJson('graph')).then((g) =>
		renderGraph(must(s, '.cfg-graph'), g)
	);

/** Draws the graph and highlights the key instructions at once (no animation).
 * @param {HTMLElement} s */
export const showGraph = (s) =>
	drawGraph(s).then((g) => {
		addClass(g.hot, 'hl');
	});

/** The grey line under a step's output: timing and caveats.
 * @param {CastStep} st */
function castNote(st) {
	let note = `# ${st.ms} ms`;
	if (st.trimmed) {
		note += ' · ⋮ marks lines left out';
	}
	if (st.cmd.startsWith('make rea-')) {
		note += ' · includes npx and Ghidra startup';
	} else if (st.cmd.startsWith('make')) {
		note += ' · includes Ghidra startup';
	}
	return note;
}

/** Highlighted HTML for one output line, by what the step printed.
 * @param {CastStep} st
 * @param {string} l
 * @param {string} tool  the last mini-rea tool call above this line ("" before the first) */
function castHighlight(st, l, tool) {
	if (l.startsWith('⋮')) {
		return `<span class="cut">${l}</span>`;
	}
	if (st.label === 'Disassemble') {
		return hlAsmLine(l);
	}
	if (st.label === 'Decompile' || tool === 'decompile') {
		return hlC(l);
	}
	if (tool === 'try_decrypt' && l.trim()) {
		return `<span class="tk-ok">${esc(l)}</span>`; // the plaintext
	}
	return hlLog(l);
}

/** Highlighted HTML for a step's output lines; a "> tool …" line changes how the lines under it are colored.
 * @param {CastStep} st */
function castLines(st) {
	let tool = '';
	return st.lines.map((l) => {
		const call = /^> (?<tool>[a-z_]+)/.exec(l);
		if (call) {
			tool = call.groups?.tool ?? '';
			return `<span class="o">${hlLog(l)}</span>`;
		}
		return `<span class="o">${castHighlight(st, l, tool) || ' '}</span>`;
	});
}

/** Fills the window title and the caption under a recording slide's terminal.
 * @param {HTMLElement} s
 * @param {Cast} c */
export function castMeta(s, c) {
	let title = c.tool;
	if (c.provider) {
		title = `${c.tool} · ${c.provider}`;
	}
	must(s, '.cast-title').textContent = title;
	must(s, '.cast-meta').innerHTML =
		`Real output, ${c.recordedAt.slice(0, 10)}<span class="cast-hint"></span>`;
}

/** Long outputs are shown whole: short lines flow into two columns, long
 * lists get a smaller font, and very long lines wrap.
 * @param {CastStep} st */
function castLayout(st) {
	const longest = Math.max(...st.lines.map((l) => l.length));
	if (longest > 110) {
		return 'wrap'; // as a terminal does
	}
	if (st.lines.length <= 14) {
		return '';
	}
	if (longest <= 60) {
		return 'cols';
	}
	return 'dense';
}

/** Builds one box per step in the slide's terminal; returns the parts to animate.
 * @param {HTMLElement} s
 * @param {Cast} c
 * @returns {{ b: HTMLElement, cmd: HTMLElement, out: HTMLElement }[]} */
export function castBoxes(s, c) {
	const body = must(s, '.cast-body');
	body.replaceChildren();
	return c.steps.map((st) => {
		const b = document.createElement('div');
		const cmd = document.createElement('div');
		const out = document.createElement('div');
		const layout = castLayout(st);
		if (layout) {
			out.classList.add(layout);
		}
		out.innerHTML = `${castLines(st).join('')}<span class="o cm">${castNote(st)}</span>`;
		b.append(cmd, out);
		body.append(b);
		return { b, cmd, out };
	});
}
