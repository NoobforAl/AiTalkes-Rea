/* Manual stepping: a slide can hold back its later steps until the presenter presses Space / →.
   The current slide sets `state.advance`; it returns true when it used the key (otherwise Reveal
   moves to the next slide). */
import { state } from './state.js';

/** The keys that mean "next", as in Reveal. */
const NEXT_KEYS = new Set([' ', 'ArrowRight', 'ArrowDown', 'PageDown', 'n', 'N']);

/**
 * Gives the current slide the first chance to use a "next" key, before Reveal's own handler.
 * @returns {void}
 */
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

/** How far a finger has to move sideways before it counts as a swipe, in screen pixels (Reveal uses 40). */
const SWIPE = 40;

/**
 * Touch screens: a swipe to the left and the on-screen "next" arrow give the current slide the same first chance as
 * the keys. Reveal reacts to both inside its own copy of the deck (to pointer events, where the browser has them), so the
 * events are caught on their way down, before they reach it.
 * @returns {void}
 */
export function installTouchStepping() {
	let startX = 0;
	let startY = 0;
	let used = false; // this finger already advanced a step: Reveal must not see the rest of the swipe
	window.addEventListener(
		'pointerdown',
		(e) => {
			used = false;
			startX = e.clientX;
			startY = e.clientY;
		},
		true
	);
	window.addEventListener(
		'pointermove',
		(e) => {
			if (e.pointerType !== 'touch' || !e.isPrimary) {
				return;
			}
			if (!used) {
				const dx = e.clientX - startX;
				if (dx > -SWIPE || Math.abs(dx) < Math.abs(e.clientY - startY) || !state.advance?.()) {
					return;
				}
				used = true;
			}
			e.stopImmediatePropagation();
		},
		true
	);
	// the arrows act on touchstart and click (touchend on Android): one tap may bring several of these
	let tapAt = 0;
	let tapUsed = false;
	for (const type of ['touchstart', 'touchend', 'click']) {
		window.addEventListener(
			type,
			(e) => {
				if (!(e.target instanceof Element && e.target.closest('.navigate-right, .navigate-next'))) {
					return;
				}
				if (type === 'touchstart' || Date.now() - tapAt > 700) {
					tapAt = Date.now();
					tapUsed = Boolean(state.advance?.());
				}
				if (tapUsed) {
					if (e.cancelable) {
						e.preventDefault();
					}
					e.stopImmediatePropagation();
				}
			},
			{ capture: true, passive: false }
		);
	}
}
