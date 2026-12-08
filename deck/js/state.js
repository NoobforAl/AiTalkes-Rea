/* State shared by the slide animations. ES module bindings cannot be reassigned by importers,
   so the mutable parts live on one object. */

/** @typedef {import('./types.js').Timeline} Timeline */

export const state = {
	/** The timeline of the slide being shown (created by enter() in app.js). @type {Timeline | null} */
	tl: null,
	/** Manual stepping: the current slide sets this; it returns true when it used the key. @type {(() => boolean) | null} */
	advance: null,
};

/** The active timeline. Only call this from an animation, which enter() starts after creating it.
 * @returns {Timeline} */
export function timeline() {
	if (!state.tl) {
		throw new Error('no active timeline');
	}
	return state.tl;
}
