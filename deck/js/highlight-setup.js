/* Syntax-highlights the static code on the slides once, at load. */
import { q } from './dom.js';
import { highlightDOM } from './highlight.js';

/**
 * Colors every static listing; the recordings are colored when they are loaded (casts.js).
 * @returns {void}
 */
export function highlightSlides() {
	for (const el of q(document, '.code[data-lang]')) {
		highlightDOM(el, el.dataset.lang ?? 'c');
	}
	for (const el of q(document, '.maprow > .ltr')) {
		let lang = 'c';
		if (el.classList.contains('hlc')) {
			lang = 'asm';
		}
		highlightDOM(el, lang);
	}
	for (const el of q(document, '.cover .deco .r')) {
		highlightDOM(el, 'asm');
	}
	for (const el of q(
		document,
		'[data-anim=term-recon] .out1, [data-anim=term-recon] .out2, [data-anim=flow] .term .body'
	)) {
		highlightDOM(el, 'log');
	}
}
