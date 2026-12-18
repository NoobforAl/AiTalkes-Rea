/* Syntax-highlights the static code on the slides once, at load. */
import { q } from './dom.js';
import { esc, highlightDOM, hlCmd } from './highlight.js';

/**
 * Colors every static listing; the recordings are colored when they are loaded (casts.js).
 * @returns {void}
 */
export function highlightSlides() {
	for (const el of q(document, '.code[data-lang]')) {
		highlightDOM(el, el.dataset.lang ?? 'c');
	}
	for (const el of q(document, '.cover:not(#thanks) .deco .r')) {
		highlightDOM(el, 'asm');
	}
	for (const el of q(
		document,
		'[data-anim=term-recon] .out1, [data-anim=term-recon] .out2, [data-anim=flow] .term .body'
	)) {
		highlightDOM(el, 'log');
	}
	// typed into the HTML: "$ command" lines; the output under a command (until the next prompt) is colored as a log
	for (const p of q(document, '.term .body > .p')) {
		const n = p.nextSibling;
		if (n?.nodeType !== Node.TEXT_NODE) {
			continue;
		}
		const text = /** @type {Text} */ (n).data;
		const cut = text.indexOf('\n');
		let cmd = text;
		let rest = '';
		if (cut >= 0) {
			cmd = text.slice(0, cut);
			rest = text.slice(cut);
		}
		const lead = /^\s*/.exec(cmd)?.[0] ?? '';
		const trail = /\s*$/.exec(cmd)?.[0] ?? '';
		const tpl = document.createElement('template');
		tpl.innerHTML = lead + hlCmd(cmd.trim()) + trail + esc(rest);
		n.replaceWith(tpl.content);
	}
	for (const el of q(document, '.term .body')) {
		if (el.querySelector('.p') && !el.closest('[data-anim=term-recon]')) {
			highlightDOM(el, 'log'); // the output under the commands, also between highlight boxes
		}
	}
}
