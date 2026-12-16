/* The fully readable (no animation) state of every slide: used for print / reduced motion, and as the
   starting point before an animation plays. */

import { agentGuiStatic } from './anims/agentgui.js';
import { castBoxes, castMeta, loadCast } from './casts.js';
import { CMD_INFO, CMD_REA, CMD_STRINGS } from './config.js';
import { glyph, plain, plainEl } from './decrypt-data.js';
import { addClass, q } from './dom.js';
import { fillStatic } from './typing.js';

/** Makes one slide fully readable when animations are off.
 * @param {HTMLElement} s */
export function staticState(s) {
	let cmd = CMD_INFO;
	if (s.dataset.anim === 'term-rea') {
		cmd = CMD_REA;
	}
	fillStatic(s.querySelector('.cmd1'), cmd, '$ ');
	fillStatic(s.querySelector('.cmd2'), CMD_STRINGS, '$ ');
	addClass(q(s, '[data-note]'), 'hl');
	if (s.dataset.anim === 'agentgui') {
		agentGuiStatic(s);
	}
	if (s.dataset.anim === 'decrypt') {
		q(s, '.b').forEach((c, i) => {
			c.classList.add('dec');
			const first = c.firstElementChild;
			if (first) {
				first.textContent = glyph(plain[i]);
			}
		});
		plainEl.textContent = plain.join('').trim();
	}
}

/** Recorded slides: show the last recorded step when animations are off. */
export function showLastCastSteps() {
	for (const s of q(document, '[data-anim=cast]')) {
		loadCast(s.dataset.cast ?? '').then((c) => {
			castMeta(s, c);
			const boxes = castBoxes(s, c);
			const i = c.steps.length - 1;
			boxes[i].b.classList.add('on');
			fillStatic(boxes[i].cmd, c.steps[i].cmd, '$ ');
		});
	}
}

/** Puts the static fallback on every slide, so it is in place before the first animation runs. */
export function prepareAllSlides() {
	for (const s of q(document, '.slides section')) {
		staticState(s);
	}
}
