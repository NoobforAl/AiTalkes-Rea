/* Manual stepping: a slide can hold back its later steps until the presenter presses Space / →.
   The current slide sets `state.advance`; it returns true when it used the key (otherwise Reveal
   moves to the next slide). */
import { state } from './state.js';

const NEXT_KEYS = new Set([' ', 'ArrowRight', 'ArrowDown', 'PageDown', 'n', 'N']);

export function installManualStepping() {
	window.addEventListener(
		'keydown',
		(e) => {
			const { advance } = state;
			if (!advance || !NEXT_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey || !advance()) {
				return;
			}
			e.preventDefault();
			e.stopImmediatePropagation();
		},
		true
	);
}
