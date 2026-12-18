/* Entrance animations for the cover, contents, section dividers and plain card slides. */
import { q } from '../dom.js';
import { timeline } from '../state.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** @type {Record<string, SlideAnim>} */
export const introAnims = {
	/** The title slide. */
	cover(s) {
		const tl = timeline();
		tl.from(q(s, '.badge,h1,.sub'), {
			y: 40,
			autoAlpha: 0,
			duration: 0.7,
			stagger: 0.18,
			ease: 'power3.out',
		})
			.from(
				q(s, '.blob,.blob2'),
				{ scale: 0.6, autoAlpha: 0, duration: 0.9, stagger: 0.15, ease: 'power2.out' },
				0
			)
			.from(q(s, '.deco'), { y: 40, autoAlpha: 0, duration: 0.7, ease: 'power3.out' }, 0.5)
			.from(q(s, '.deco .r'), { x: -20, autoAlpha: 0, duration: 0.35, stagger: 0.15 }, 0.8);
	},
	/** The contents list. */
	toc(s) {
		timeline().from(q(s, 'h2'), { y: -20, autoAlpha: 0, duration: 0.4 }).from(q(s, '.toc li'), {
			x: -60,
			autoAlpha: 0,
			duration: 0.45,
			stagger: 0.12,
			ease: 'power2.out',
		});
	},
	/** A chapter divider. */
	divider(s) {
		timeline()
			.from(q(s, '.big-n'), { scale: 0.5, autoAlpha: 0, duration: 0.6, ease: 'back.out(1.6)' })
			.from(q(s, 'h2,p'), { x: -60, autoAlpha: 0, duration: 0.6, stagger: 0.15 }, '-=0.2')
			.from(q(s, '.blob'), { scale: 0.7, autoAlpha: 0, duration: 0.9 }, 0);
	},
	/** The default: the cards and boxes of a slide slide in one after the other. */
	stagger(s) {
		const tl = timeline();
		tl.from(q(s, 'h2'), { y: -20, autoAlpha: 0, duration: 0.4 }).from(
			q(s, '.card,.callout,.term,.flow,.lane,.step-card,.game'),
			{ x: -80, autoAlpha: 0, duration: 0.55, stagger: 0.25, ease: 'power2.out' },
			'-=0.1'
		);
		const icons = q(s, '.card .ico'); // not every card slide has them; GSAP warns on an empty target
		if (icons.length > 0) {
			tl.from(
				icons,
				{ scale: 0, rotation: -25, duration: 0.5, stagger: 0.25, ease: 'back.out(2)' },
				0.6
			);
		}
	},
};
