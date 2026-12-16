/* Animations for the terminal slides: typed commands, and the replayed recordings. */
import { gsap } from 'gsap';
import { castBoxes, castMeta, loadCast } from '../casts.js';
import { CMD_INFO, CMD_REA, CMD_STRINGS, JUMP_END } from '../config.js';
import { must, q } from '../dom.js';
import { state, timeline } from '../state.js';
import { setPhase } from '../stepper.js';
import { typeInto } from '../typing.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** @type {Record<string, SlideAnim>} */
export const terminalAnims = {
	/** Recon and strings: two typed commands, each followed by its output. */
	'term-recon'(s) {
		const tl = timeline();
		const [c1, c2] = [must(s, '.cmd1'), must(s, '.cmd2')];
		setPhase(1);
		tl.set(q(s, '.out1,.out2,.out3'), { autoAlpha: 0 });
		typeInto(tl, c1, CMD_INFO, { prompt: '$ ' });
		tl.to(must(s, '.out1'), { autoAlpha: 1, duration: 0.4 }).add(() => setPhase(2), '+=0.5');
		typeInto(tl, c2, CMD_STRINGS, { prompt: '$ ' });
		tl.to(must(s, '.out2'), { autoAlpha: 1, duration: 0.4 })
			.fromTo(
				q(s, '.out2 .k'),
				{ backgroundColor: 'rgba(200,230,201,0)' },
				{ backgroundColor: '#C8E6C9', duration: 0.5 }
			)
			.to(must(s, '.out3'), { autoAlpha: 1, y: 0, duration: 0.5 }, '+=0.2');
		tl.set(must(s, '.out3'), { y: 20 }, 0);
	},
	/** One typed REA command and its output. */
	'term-rea'(s) {
		const tl = timeline();
		setPhase(4);
		const c = must(s, '.cmd1');
		const out = must(s, '.out1');
		tl.set(out, { autoAlpha: 0 });
		typeInto(tl, c, CMD_REA, { prompt: '$ ', speed: 0.03 });
		tl.to(out, { autoAlpha: 1, duration: 0.5 });
	},
	/** A terminal above a flow diagram; the key box pulses. */
	flow(s) {
		setPhase(3);
		timeline()
			.from(q(s, '.term'), { y: 30, autoAlpha: 0, duration: 0.5 })
			.from(q(s, '.node,.arrow'), { x: -60, autoAlpha: 0, duration: 0.4, stagger: 0.25 })
			.to(q(s, '.node.key'), {
				scale: 1.06,
				duration: 0.3,
				yoyo: true,
				repeat: 3,
				ease: 'sine.inOut',
			});
	},
	/**
	 * A recording: one terminal box per recorded step. Space shows the next step, and the
	 * last step lets Reveal move on.
	 */
	cast(s) {
		const mine = state.tl;
		loadCast(s.dataset.cast ?? '').then((c) => {
			if (state.tl !== mine) {
				return; // slide changed while loading
			}
			castMeta(s, c);
			const boxes = castBoxes(s, c);
			const hint = must(s, '.cast-hint');
			let shown = -1;
			/**
			 * Types the command of one step and shows its output.
			 * @param {number} i  index of the step to show
			 */
			const play = (i) => {
				shown = i;
				const { b, cmd, out } = boxes[i];
				for (const x of boxes) {
					x.b.classList.remove('on');
				}
				b.classList.add('on');
				setPhase(c.steps[i].phase);
				if (boxes.length > 1) {
					hint.textContent = ` · ${i + 1} / ${boxes.length}`;
				}
				state.tl?.kill();
				const tl = gsap.timeline();
				state.tl = tl;
				tl.set(out.children, { autoAlpha: 0 });
				typeInto(tl, cmd, c.steps[i].cmd, { prompt: '$ ', speed: 0.02 });
				tl.to(out.children, { autoAlpha: 1, duration: 0.05, stagger: 0.07 }, '+=0.15');
			};
			play(0);
			state.advance = () => {
				if (shown + 1 >= boxes.length) {
					return false; // last step: let Reveal go to the next slide
				}
				play(shown + 1);
				return true;
			};
			if (JUMP_END) {
				play(boxes.length - 1);
				timeline().progress(1);
			}
		});
	},
};
