/* Control-flow graph in the style of a disassembler's graph view: basic blocks (address + asm) joined by jump / fall-through edges.
   Data comes from deck/casts/graph.json (written by scripts/record.mjs from Ghidra's basic-block model, `make cfg`).
   The layout is for one loop shape: entry -> loop head -> (body -> back to head | exit). */
import { esc, hlAsm } from './highlight.js';

/** @typedef {import('./types.js').GraphBlock} GraphBlock */
/** @typedef {import('./types.js').GraphData} GraphData */
/** @typedef {import('./types.js').GraphRole} GraphRole */
/** @typedef {import('./types.js').RenderedGraph} RenderedGraph */

/** The SVG namespace. */
const NS = 'http://www.w3.org/2000/svg';
/**
 * The label in the header of each block.
 * @type {Record<GraphRole, string>}
 */
const ROLE_TAG = { entry: 'entry', head: 'loop head', body: 'loop body', exit: 'exit' };
/** Space between the left column and the loop body, in pixels. */
const GAP_X = 180;
/** Space between the blocks of the left column, in pixels. */
const GAP_Y = 56;
/** Order the blocks are added to the page. @type {GraphRole[]} */
const ROLES = ['entry', 'head', 'body', 'exit'];

/**
 * Finds which block plays which part of the loop; throws when the graph has no loop.
 * @param {GraphBlock[]} blocks
 * @returns {Record<GraphRole, GraphBlock>}
 */
function classify(blocks) {
	const by = new Map(blocks.map((b) => [b.addr, b]));
	/**
	 * A hex address as a number.
	 * @param {string} a
	 */
	const num = (a) => Number.parseInt(a, 16);
	const head = blocks.find(
		(b) => b.jump && b.fail && blocks.some((o) => o.jump === b.addr && num(o.addr) > num(b.addr))
	);
	if (!head) {
		throw new Error('graph.json: no loop found');
	}
	const body = by.get(head.fail ?? '');
	const exit = by.get(head.jump ?? '');
	if (!body || !exit) {
		throw new Error('graph.json: the loop head has no body or exit block');
	}
	return { entry: blocks[0], head, body, exit };
}

/** One basic block as a box with a header and its instructions.
 * @param {GraphRole} role
 * @param {GraphBlock} b
 * @returns {HTMLElement} */
function blockEl(role, b) {
	const el = document.createElement('div');
	el.className = `cfg-node ${role}`;
	/**
	 * One instruction as a highlighted line.
	 * @param {import('./types.js').GraphIns} i
	 */
	const line = (i) => {
		let hot = '';
		if (i.hot) {
			hot = ' hot';
		}
		return `<div class="cfg-ln${hot}"><span class="tk-addr">${esc(i.addr)}</span>  ${hlAsm(i.text)}</div>`;
	};
	el.innerHTML =
		`<div class="cfg-head"><b>${esc(b.addr)}</b><i>${ROLE_TAG[role]}</i></div>` +
		b.ins.map(line).join('');
	return el;
}

/**
 * Creates an SVG element.
 * @param {string} tag
 * @param {Record<string, string | number>} [attrs]
 * @returns {SVGElement}
 */
function svg(tag, attrs = {}) {
	const el = document.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) {
		el.setAttribute(k, String(v));
	}
	return el;
}

/**
 * Draws the graph into `host` (must be visible, so the blocks can be measured). Returns the parts to animate.
 * @param {HTMLElement} host
 * @param {GraphData} g
 * @returns {RenderedGraph}
 */
export function renderGraph(host, g) {
	host.replaceChildren();
	const roles = classify(g.blocks);
	const nodes = /** @type {Record<GraphRole, HTMLElement>} */ ({});
	for (const role of ROLES) {
		nodes[role] = blockEl(role, roles[role]);
		host.append(nodes[role]);
	}

	/* measure, then place: entry / head / exit stacked on the left, the loop body to their right */
	const size = Object.fromEntries(
		Object.entries(nodes).map(([r, el]) => [r, { w: el.offsetWidth, h: el.offsetHeight }])
	);
	const colW = Math.max(size.entry.w, size.head.w, size.exit.w);
	/** @type {Record<GraphRole, { x: number, y: number }>} */
	const pos = {
		entry: { x: (colW - size.entry.w) / 2, y: 0 },
		head: { x: (colW - size.head.w) / 2, y: size.entry.h + GAP_Y },
		body: { x: colW + GAP_X, y: 0 },
		exit: { x: 0, y: 0 }, // placed below, once the head's height is known
	};
	pos.exit = { x: (colW - size.exit.w) / 2, y: pos.head.y + size.head.h + GAP_Y };
	for (const r of ROLES) {
		Object.assign(nodes[r].style, { left: `${pos[r].x}px`, top: `${pos[r].y}px` });
	}
	/**
	 * A placed block: its position, its size, and its right and bottom edge.
	 * @param {GraphRole} r
	 */
	const box = (r) => ({ ...pos[r], ...size[r], r: pos[r].x + size[r].w, b: pos[r].y + size[r].h });
	const [entry, head, body, exit] = ROLES.map(box);
	const width = body.r;
	const height = Math.max(body.b, exit.b);
	host.style.width = `${width}px`;
	host.style.height = `${height}px`;

	/* edges */
	const canvas = svg('svg', {
		class: 'cfg-edges',
		width,
		height,
		viewBox: `0 0 ${width} ${height}`,
	});
	const defs = svg('defs');
	for (const kind of ['flow', 'true', 'false']) {
		const m = svg('marker', {
			id: `cfg-arrow-${kind}`,
			viewBox: '0 0 10 10',
			refX: 8,
			refY: 5,
			markerWidth: 5,
			markerHeight: 5,
			orient: 'auto-start-reverse',
		});
		m.append(svg('path', { d: 'M0 0 L10 5 L0 10 z', class: `cfg-tip ${kind}` }));
		defs.append(m);
	}
	canvas.append(defs);

	/** @type {SVGPathElement[]} */
	const edges = [];
	/** @type {HTMLElement[]} */
	const labels = [];
	/** @param {'flow' | 'true' | 'false' | 'back'} kind
	 * @param {[number, number][]} pts  polyline corners
	 * @param {{ text: string, x: number, y: number }} [label] */
	const edge = (kind, pts, label) => {
		let marker = kind;
		if (kind === 'back') {
			marker = 'flow';
		}
		const p = /** @type {SVGPathElement} */ (
			svg('path', {
				class: `cfg-edge ${kind}`,
				d: `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')}`,
				'marker-end': `url(#cfg-arrow-${marker})`,
			})
		);
		canvas.append(p);
		edges.push(p);
		if (label) {
			const l = document.createElement('div');
			l.className = `cfg-label ${kind}`;
			l.textContent = label.text;
			host.append(l);
			Object.assign(l.style, { left: `${label.x}px`, top: `${label.y}px` });
			labels.push(l);
		}
	};

	const cx = colW / 2;
	const xFalse = colW + 50;
	const xBack = colW + 110;
	const lastLn = /** @type {HTMLElement} */ (nodes.body.lastElementChild);
	const jmpY = body.y + lastLn.offsetTop + lastLn.offsetHeight / 2;

	// entry falls through into the loop head
	edge('flow', [
		[cx, entry.b],
		[cx, head.y],
	]);
	// jae not taken (i < len): into the loop body
	edge(
		'false',
		[
			[head.r, head.y + 30],
			[xFalse, head.y + 30],
			[xFalse, body.y + 26],
			[body.x, body.y + 26],
		],
		{ text: 'i < len', x: xFalse + 10, y: body.y + 62 }
	);
	// jae taken (i >= len): leave the loop
	edge(
		'true',
		[
			[cx, head.b],
			[cx, exit.y],
		],
		{ text: 'i ≥ len', x: cx + 14, y: head.b + 12 }
	);
	// jmp at the end of the body: back to the loop head
	edge(
		'back',
		[
			[body.x, jmpY],
			[xBack, jmpY],
			[xBack, head.b - 22],
			[head.r, head.b - 22],
		],
		{ text: 'jmp', x: xBack - 76, y: jmpY - 52 }
	);

	host.prepend(canvas);
	return {
		nodes: Object.values(nodes),
		nodeMap: nodes,
		edges,
		labels,
		hot: /** @type {HTMLElement[]} */ ([...host.querySelectorAll('.cfg-ln.hot')]),
	};
}
