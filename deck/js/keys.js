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

/** The key codes the speaker view sends for "next": Space, PageDown, →, ↓, N. */
const NEXT_CODES = new Set([32, 34, 39, 40, 78]);

/** Marks our messages between the speaker view and the main window. */
const SPEAKER_KEY = 'aitalks-speaker-key';

/**
 * Speaker view (S). A key pressed there goes to the speaker window's own copy of the deck (its "current slide"
 * preview, loaded with ?receiver), which would change slide by itself and skip the agent's and the recordings' steps.
 * Here that copy sends every key to the main window instead; the main window gives the current slide the first chance
 * at a "next" key, as for a key pressed on it, and the speaker view follows the main window.
 * @param {import('./types.js').RevealDeck} deck
 * @returns {void}
 */
export function installSpeakerStepping(deck) {
	const main = window.parent?.opener;
	if (new URLSearchParams(location.search).has('receiver') && main && window.parent !== window) {
		// caught before Reveal's own message handler (capture listeners on window run first), which would press the key here
		window.addEventListener(
			'message',
			(e) => {
				if (
					e.origin !== location.origin ||
					typeof e.data !== 'string' ||
					!e.data.includes('"triggerKey"')
				) {
					return;
				}
				const { method, args } = JSON.parse(e.data);
				if (method !== 'triggerKey') {
					return;
				}
				e.stopImmediatePropagation();
				main.postMessage(
					JSON.stringify({ namespace: SPEAKER_KEY, keyCode: args?.[0] }),
					location.origin
				);
			},
			true
		);
		return;
	}
	window.addEventListener('message', (e) => {
		if (
			e.origin !== location.origin ||
			typeof e.data !== 'string' ||
			!e.data.includes(SPEAKER_KEY)
		) {
			return;
		}
		const { namespace, keyCode } = JSON.parse(e.data);
		if (namespace !== SPEAKER_KEY || typeof keyCode !== 'number') {
			return;
		}
		if (NEXT_CODES.has(keyCode) && state.advance?.()) {
			return;
		}
		deck.triggerKey(keyCode);
	});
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
