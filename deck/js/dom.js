/* Small DOM helpers. */

/** All elements under `root` that match `sel`, as a real array.
 * @param {ParentNode} root
 * @param {string} sel
 * @returns {HTMLElement[]} */
export const q = (root, sel) => /** @type {HTMLElement[]} */ ([...root.querySelectorAll(sel)]);

/** The first match; throws when the slide markup lacks it, instead of failing later on null.
 * @param {ParentNode} root
 * @param {string} sel
 * @returns {HTMLElement} */
export function must(root, sel) {
	const el = root.querySelector(sel);
	if (!(el instanceof HTMLElement)) {
		throw new Error(`missing element: ${sel}`);
	}
	return el;
}

/** @param {string} id
 * @returns {HTMLElement} */
export const byId = (id) => must(document, `#${id}`);

/**
 * Adds a class to every element.
 * @param {Iterable<Element>} els
 * @param {string} cls
 * @returns {void}
 */
export function addClass(els, cls) {
	for (const el of els) {
		el.classList.add(cls);
	}
}

/**
 * Removes a class from every element.
 * @param {Iterable<Element>} els
 * @param {string} cls
 * @returns {void}
 */
export function removeClass(els, cls) {
	for (const el of els) {
		el.classList.remove(cls);
	}
}
