/* The typed-command effect used by the terminal slides. */
import { hlCmd } from './highlight.js';
/** @typedef {import('./types.js').Timeline} Timeline */

/** Types `text` into `el` on timeline `t`, after a prompt, with a blinking cursor.
 * @param {Timeline} t
 * @param {HTMLElement} el
 * @param {string} text
 * @param {{ prompt?: string, speed?: number, at?: number | string }} [options]  `speed` is seconds per character */
export function typeInto(t, el, text, { prompt = '', speed = 0.035, at } = {}) {
	const o = { n: 0 };
	t.set(el, { innerHTML: `<span class="p">${prompt}</span><span class="cur"></span>` }, at);
	t.to(o, {
		n: text.length,
		duration: Math.max(0.4, text.length * speed),
		ease: 'none',
		/** Shows the characters typed so far, and the cursor. */
		onUpdate() {
			el.innerHTML = `<span class="p">${prompt}</span>${hlCmd(text.slice(0, Math.round(o.n)))}<span class="cur"></span>`;
		},
		/** Leaves the full command, without the cursor. */
		onComplete() {
			el.innerHTML = `<span class="p">${prompt}</span>${hlCmd(text)}`;
		},
	});
}

/** The finished line, with no animation. A missing element is skipped.
 * @param {HTMLElement | null} el
 * @param {string} text
 * @param {string} prompt */
export const fillStatic = (el, text, prompt) => {
	if (el) {
		el.innerHTML = `<span class="p">${prompt}</span>${hlCmd(text)}`;
	}
};
