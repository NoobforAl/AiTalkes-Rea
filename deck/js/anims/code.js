/* Animations for slides that walk through code: source, disassembly and the source-to-asm map. */
import { q, removeClass } from '../dom.js';
import { timeline } from '../state.js';
import { setPhase } from '../stepper.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** @type {Record<string, SlideAnim>} */
export const codeAnims = {
	/** A listing: lines, then notes, then the highlighted lines. */
	code(s) {
		timeline()
			.from(q(s, '.ln'), { x: -30, autoAlpha: 0, duration: 0.35, stagger: 0.12 })
			.from(q(s, '.bullets li'), { x: -50, autoAlpha: 0, duration: 0.5, stagger: 0.3 }, 0.4)
			.fromTo(
				q(s, '.ln.hl'),
				{ backgroundColor: 'rgba(200,230,201,0)' },
				{ backgroundColor: '#C8E6C9', duration: 0.6 },
				'-=0.2'
			);
	},
	/** A walkthrough: each `data-step` highlights its lines and shows the note with the same number. */
	walk(s) {
		const tl = timeline();
		const lines = q(s, '.code .ln');
		const caps = q(s, '.caps li');
		const stepIds = [...new Set(q(s, '.code [data-step]').map((l) => l.dataset.step))];
		tl.from(q(s, '.code'), { autoAlpha: 0, y: 20, duration: 0.4 }).set(caps, { autoAlpha: 0 });
		for (const st of stepIds) {
			tl.add(() => {
				for (const l of lines) {
					l.classList.toggle('hl', l.dataset.step === st);
				}
				for (const c of caps) {
					c.classList.toggle('now', c.dataset.step === st);
				}
			}, '+=0.9').to(
				caps.filter((c) => c.dataset.step === st),
				{ autoAlpha: 1, x: 0, duration: 0.4 },
				'<'
			);
		}
		tl.add(() => {
			removeClass(lines, 'hl');
			removeClass(caps, 'now');
		}, '+=0.9');
		const callouts = q(s, '.callout'); // not every walk slide has one; GSAP warns on an empty target
		if (callouts.length > 0) {
			tl.from(callouts, { y: 20, autoAlpha: 0, duration: 0.5 });
		}
	},
	/** Source next to assembly, one pair at a time. */
	map(s) {
		timeline()
			.from(q(s, '.maphead'), { autoAlpha: 0, duration: 0.3 })
			.from(q(s, '.maprow'), { x: -60, autoAlpha: 0, duration: 0.45, stagger: 0.6 })
			.from(q(s, '.callout'), { y: 20, autoAlpha: 0, duration: 0.5 }, '+=0.3');
	},
	/** A disassembly: each line with `data-note` is highlighted together with its note. */
	asm(s) {
		const tl = timeline();
		setPhase(4);
		const lines = q(s, '.ln');
		const notes = q(s, '.notes li');
		tl.from(lines, { x: -30, autoAlpha: 0, duration: 0.3, stagger: 0.04 });
		tl.set(notes, { autoAlpha: 0 });
		q(s, '[data-note]').forEach((ln, i) => {
			tl.add(() => ln.classList.add('hl'), '+=0.4')
				.to(notes[i], { autoAlpha: 1, x: 0, duration: 0.4 }, '<')
				.add(() => {
					if (i === 3) {
						setPhase(5);
					}
				}, '<');
		});
	},
};
