/* Entry point: configures Reveal and starts the per-slide animations.
   The pieces live in the other files in js/ (config, state, stepper, casts, anims/, ...). */
import { gsap } from 'gsap';
import { anims } from './anims/index.js';
import { buildScenes } from './anims/scenes.js';
import { showGraph } from './casts.js';
import { JUMP_END, STATIC } from './config.js';
import { byId, must, q } from './dom.js';
import { highlightSlides } from './highlight-setup.js';
import { installManualStepping, installSpeakerStepping, installTouchStepping } from './keys.js';
import { installSourcePopup } from './sources.js';
import { state } from './state.js';
import { prepareAllSlides, showLastCastSteps, staticState } from './static-state.js';
import { bar, setPhase } from './stepper.js';

/** @typedef {import('./types.js').RevealDeck} RevealDeck */

/** Reveal's constructor. It is a classic build, loaded by a <script> tag (avoids .mjs MIME issues on Windows). */
const Reveal = /** @type {new (options: Record<string, unknown>) => RevealDeck} */ (
	Reflect.get(window, 'Reveal')
);

buildScenes();
installSourcePopup();
installManualStepping();
installTouchStepping();
highlightSlides();

/** The slide deck. */
const deck = new Reveal({
	width: 1920,
	height: 1080,
	margin: 0,
	minScale: 0.1,
	maxScale: 2,
	rtl: false,
	hash: true,
	controls: matchMedia('(pointer: coarse)').matches, // arrows on touch screens only: the projector view stays clean
	controlsTutorial: false,
	controlsLayout: 'bottom-right',
	scrollActivationWidth: null, // no scroll view on narrow screens: the stepper and footer expect one slide at a time
	progress: true,
	slideNumber: false,
	transition: 'fade',
	transitionSpeed: 'fast',
	backgroundTransition: 'none',
	center: false,
	pdfSeparateFragments: false,
	plugins: [Reflect.get(window, 'RevealNotes')], // S opens the speaker view: this slide, the next one, a timer
});
installSpeakerStepping(deck);

/** The style="..." attributes written in index.html; enter() clears every inline style, so it has to put these back. */
const ownStyles = new Map(
	q(document, '.slides section [style]').map((el) => [el, el.style.cssText])
);

/** The label in the footer: the part of the talk this slide belongs to. */
const footerLabel = must(document, '.footer .label');
/** The title of the talk, as written in index.html. */
const talkTitle = footerLabel.textContent;
/** The parts of the talk: the id of each part's first slide and its title, from the Contents slide. */
const parts = new Map(
	q(document, '.toc a').map((a) => [
		(a.getAttribute('href') ?? '').replace('#/', ''),
		must(a, 'b').textContent,
	])
);

/** The part of the talk a slide belongs to; the talk's title before the first part and on the last slide.
 * @param {HTMLElement} s
 * @returns {string | null} */
function partOf(s) {
	if (s.classList.contains('cover')) {
		return talkTitle;
	}
	const slides = deck.getSlides();
	for (let i = slides.indexOf(s); i >= 0; i--) {
		const title = parts.get(slides[i].id);
		if (title) {
			return title;
		}
	}
	return talkTitle;
}

/** Runs when a slide is shown: resets the previous slide's effects, then plays this slide's animation.
 * @param {{ currentSlide: HTMLElement }} e */
function enter(e) {
	const s = e.currentSlide;
	const idx = deck.getSlides().indexOf(s);
	must(document, '.footer .num').textContent = `${idx + 1} / ${deck.getTotalSlides()}`;
	footerLabel.textContent = partOf(s);
	if (state.tl) {
		state.tl.kill();
		state.tl = null;
	}
	state.advance = null; // only the slide being shown may hold back steps
	for (const c of q(s, '.cur')) {
		c.remove();
	}
	for (const el of q(s, '*')) {
		gsap.set(el, { clearProps: 'all' });
		const own = ownStyles.get(el);
		if (own) {
			el.style.cssText = own;
		}
	}
	for (const h of q(s, '.cfg-graph')) {
		h.replaceChildren(); // positions were just cleared; it is redrawn below
	}
	const ph = Number(s.dataset.phase || 0);
	bar.classList.toggle('off', !ph);
	if (ph) {
		setPhase(ph, false);
	}
	const fn = anims[s.dataset.anim ?? ''];
	if (STATIC || !fn) {
		staticState(s);
		if (s.dataset.anim === 'graph') {
			showGraph(s);
		}
		return;
	}
	let delay = 0.15;
	if (JUMP_END) {
		delay = 0;
	}
	state.tl = gsap.timeline({ delay });
	fn(s);
	if (JUMP_END) {
		state.tl.progress(1);
	}
}

showLastCastSteps();
prepareAllSlides();

/** The layer with the stepper and the footer. */
const chrome = byId('chrome');
/**
 * Keeps the stepper/footer layer aligned with the scaled slide canvas.
 * @returns {void}
 */
function fitChrome() {
	const s = deck.getScale();
	chrome.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px, ${(innerHeight - 1080 * s) / 2}px) scale(${s})`;
}
deck.on('ready', fitChrome);
deck.on('resize', fitChrome);
/** Print: every slide is laid out at once, so the graph is drawn now and each page gets a footer of its own.
 * @returns {void} */
function preparePrint() {
	for (const s of q(document, '[data-anim=graph]')) {
		showGraph(s);
	}
	const footer = must(chrome, '.footer');
	deck.getSlides().forEach((s, i) => {
		const own = /** @type {HTMLElement} */ (footer.cloneNode(true));
		must(own, '.label').textContent = partOf(s);
		must(own, '.num').textContent = `${i + 1} / ${deck.getTotalSlides()}`;
		s.parentElement?.append(own);
	});
}
deck.on('pdf-ready', preparePrint);
deck.on('ready', enter);
deck.on('slidechanged', enter);
deck.initialize();
byId('upright-ok').addEventListener('click', () => {
	document.documentElement.classList.add('upright-ok');
	deck.layout();
});
Object.assign(window, { deck }); // exposed for debugging and the screenshot scripts
