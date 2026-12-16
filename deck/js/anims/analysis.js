/* Animations for the analysis results: control-flow graph, decryption, the agent loop, manual-vs-agent lanes. */

import { drawGraph } from '../casts.js';
import { JUMP_END } from '../config.js';
import { cipher, glyph, plain, plainEl } from '../decrypt-data.js';
import { addClass, q, removeClass } from '../dom.js';
import { state, timeline } from '../state.js';
import { setPhase } from '../stepper.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** Sets the text of a byte cell's first child (its hex or decoded character).
 * @param {HTMLElement} cell
 * @param {string} text */
function setByte(cell, text) {
	const first = cell.firstElementChild;
	if (first) {
		first.textContent = text;
	}
}

/** @type {Record<string, SlideAnim>} */
export const analysisAnims = {
	/** The control-flow graph: blocks and edges appear in the order the program runs them. */
	graph(s) {
		const tl = timeline();
		setPhase(4);
		const mine = state.tl;
		const notes = q(s, '.cfg-notes');
		tl.set(notes, { autoAlpha: 0 });
		drawGraph(s).then((g) => {
			if (state.tl !== mine) {
				return; // slide changed while loading
			}
			const { nodeMap: n, edges: e, labels: l } = g; // edges: entry->head, false, true, back; labels: false, true, back
			/**
			 * Fades the next part of the graph in.
			 * @param {Element | Element[]} els
			 */
			const reveal = (els) =>
				tl.from(els, { autoAlpha: 0, y: 14, duration: 0.45, ease: 'power2.out' }, '+=0.3');
			reveal(n.entry);
			reveal(e[0]);
			reveal(n.head);
			reveal([e[1], l[0]]);
			reveal(n.body);
			reveal([e[3], l[2]]);
			reveal([e[2], l[1]]);
			reveal(n.exit);
			tl.to(notes, { autoAlpha: 1, duration: 0.5 }, '+=0.2').add(
				() => addClass(g.hot, 'hl'),
				'+=0.3'
			);
			if (JUMP_END) {
				tl.progress(1);
			}
		});
	},
	/** The byte grid: each ciphertext byte turns into its character. */
	decrypt(s) {
		const tl = timeline();
		setPhase(5);
		const cells = q(s, '.b');
		cells.forEach((c, i) => {
			c.classList.remove('dec');
			setByte(c, cipher[i].toString(16).padStart(2, '0'));
		});
		tl.add(() => {
			plainEl.textContent = '';
		}, 0).from(q(s, 'p,.bytes'), { autoAlpha: 0, y: 20, duration: 0.5, stagger: 0.2 });
		const o = { n: 0 };
		tl.to(o, {
			n: cells.length,
			duration: 3.2,
			ease: 'none',
			delay: 0.4,
			/** Decodes the cells the counter has passed. */
			onUpdate() {
				const k = Math.round(o.n);
				cells.forEach((c, i) => {
					if (i < k && !c.classList.contains('dec')) {
						c.classList.add('dec');
						setByte(c, glyph(plain[i]));
					}
				});
				plainEl.textContent = plain.slice(0, k).join('').replace(/\n/g, '');
			},
		})
			.add(() => setPhase(6))
			.add(() => setPhase(7), '+=0.6')
			.fromTo(plainEl, { scale: 0.98 }, { scale: 1, duration: 0.4, ease: 'back.out(2)' });
	},
	/** The agent loop: the boxes appear, then the stepper runs through all six phases. */
	loop(s) {
		const tl = timeline();
		tl.from(q(s, '.node,.arrow'), { x: -60, autoAlpha: 0, duration: 0.4, stagger: 0.25 });
		for (let p = 1; p <= 6; p++) {
			let wait = '+=0.55';
			if (p === 1) {
				wait = '+=0.2';
			}
			tl.add(() => setPhase(p), wait);
		}
		tl.from(q(s, '.callout'), { y: 20, autoAlpha: 0, duration: 0.5 });
	},
	/** Manual against agent: the steps of each lane light up, the agent's faster. */
	lanes(s) {
		const tl = timeline();
		const manual = q(s, '[data-lane="manual"] .chip');
		const agent = q(s, '[data-lane="agent"] .chip');
		/**
		 * A callback that lights up one step.
		 * @param {HTMLElement} c
		 */
		const on = (c) => () => c.classList.add('on');
		removeClass(manual, 'on');
		removeClass(agent, 'on');
		tl.from(q(s, 'h2'), { y: -20, autoAlpha: 0, duration: 0.4 });
		manual.forEach((c, i) => {
			let wait = '+=0.9';
			if (i === 0) {
				wait = '+=0.2';
			}
			tl.add(on(c), wait);
		});
		agent.forEach((c, i) => {
			let wait = '+=0.25';
			if (i === 0) {
				wait = '+=0.3';
			} else if (i === agent.length - 1) {
				wait = '+=0.8';
			}
			tl.add(on(c), wait);
		});
		tl.from(q(s, '.card'), { y: 30, autoAlpha: 0, duration: 0.5, stagger: 0.25 }, '+=0.3');
	},
};
