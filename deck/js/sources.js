/* Click a file path on a slide (<button class="src-link" data-source="...">) to read that code in a popup.
   The code comes from casts/sources.json, written by scripts/sources.mjs (`make sources`). */
import { loadJson } from './casts.js';
import { must, q } from './dom.js';
import { esc, hlC, hlJs } from './highlight.js';

/** @typedef {import('./types.js').SourceFile} SourceFile */
/** @typedef {import('./types.js').SourceData} SourceData */

/** The popup; one for the whole deck. */
const pop = document.createElement('dialog');
pop.className = 'src-pop';
pop.innerHTML = `<header><b class="path"></b><span class="ver"></span>
	<a class="gh" target="_blank" rel="noopener">Open on GitHub ↗</a>
	<button type="button" class="close" aria-label="Close">✕</button></header>
	<div class="lines" tabindex="0" autofocus></div>`;

/** "3-5,9" to the set 3, 4, 5, 9.
 * @param {string} ranges */
function lineSet(ranges) {
	/** @type {Set<number>} */
	const set = new Set();
	for (const r of ranges.split(',')) {
		const [a, b = a] = r.split('-').map(Number);
		for (let n = a; n <= b; n++) {
			set.add(n);
		}
	}
	return set;
}

/** One stored part of a file as numbered, highlighted lines.
 * @param {SourceFile} f
 * @param {{ start: number, text: string }} part */
function partHtml(f, part) {
	const hot = lineSet(f.hot);
	let hl = hlJs;
	if (f.lang === 'c') {
		hl = hlC;
	}
	let inComment = false;
	return part.text
		.split('\n')
		.map((line, i) => {
			const n = part.start + i;
			let html = '';
			if (inComment || line.trimStart().startsWith('/*')) {
				html = `<span class="tk-comment">${esc(line)}</span>`;
				inComment = !line.includes('*/');
			} else {
				html = hl(line);
			}
			let cls = 'l';
			if (hot.has(n)) {
				cls = 'l hot';
			}
			return `<div class="${cls}"><i>${n}</i><code>${html || ' '}</code></div>`;
		})
		.join('');
}

/** @param {string} id  key in sources.json */
async function open(id) {
	const data = /** @type {SourceData} */ (await loadJson('sources'));
	const f = data.files[id];
	if (!f) {
		throw new Error(`sources.json has no "${id}"`);
	}
	must(pop, '.path').textContent = f.path;
	must(pop, '.ver').textContent = f.version ?? 'this repository';
	const link = /** @type {HTMLAnchorElement} */ (must(pop, '.gh'));
	link.hidden = !f.url;
	link.href = f.url ?? '';
	const lines = must(pop, '.lines');
	lines.innerHTML = f.parts.map((p) => partHtml(f, p)).join('<div class="gap">⋮</div>');
	if (!pop.open) {
		pop.showModal();
	}
	// start at the code the slide shows, with a few lines above it
	const first = must(lines, '.hot');
	lines.scrollTop = first.offsetTop - lines.clientHeight * 0.15;
}

/** Call this before the other key handlers: while the popup is open, the keys belong to it. */
export function installSourcePopup() {
	document.body.append(pop);
	for (const b of q(document, '.src-link')) {
		b.addEventListener('click', () => open(b.dataset.source ?? ''));
	}
	must(pop, '.close').addEventListener('click', () => pop.close());
	pop.addEventListener('click', (e) => {
		if (e.target === pop) {
			pop.close(); // the dark area around the popup
		}
	});
	// the browser gives the focus back to the path; drop it, or Space would open the popup again
	pop.addEventListener('close', () => {
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
	});
	window.addEventListener(
		'keydown',
		(e) => {
			if (pop.open) {
				e.stopImmediatePropagation(); // Reveal must not change the slide; Esc and scrolling still work
			}
		},
		true
	);
}
