/* The RE progress stepper at the top of the slides (the 6 phases of the analysis). */
import { gsap } from 'gsap';
import { PHASES, STATIC } from './config.js';
import { byId, must, q } from './dom.js';

/** The stepper element; hidden (class "off") on slides without a phase. */
export const bar = byId('re-progress');
bar.innerHTML =
	`<div class="track"><div class="fill"></div></div>` +
	PHASES.map(
		(p, i) => `<div class="step"><div class="dot">${i + 1}</div><span>${p}</span></div>`
	).join('');
/** The six phases. */
const steps = q(bar, '.step');
/** The green part of the bar. */
const fill = must(bar, '.fill');

/** Marks phase `n` (1-based) as current and earlier ones as done, and grows the bar.
 * @param {number} n  phase; 0 or 1 leaves the bar empty
 * @param {boolean} [animate] */
export function setPhase(n, animate = true) {
	steps.forEach((s, i) => {
		s.classList.toggle('done', i < n - 1);
		s.classList.toggle('now', i === n - 1);
	});
	let pct = 0;
	if (n > 1) {
		pct = Math.min(100, ((n - 1) / (PHASES.length - 1)) * 100);
	}
	const trackW = must(bar, '.track').clientWidth;
	let duration = 0;
	if (animate && !STATIC) {
		duration = 0.6;
	}
	gsap.to(fill, { width: (trackW * pct) / 100, duration, ease: 'power2.out' });
}
