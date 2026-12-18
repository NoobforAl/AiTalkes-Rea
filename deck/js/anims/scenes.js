/* Drawn scenes: a file being encrypted, the search among 69 functions, and the evidence going round the agent loop.
   buildScenes() draws the finished picture, so print and ?static show it; the animations replay how it came about. */
import { cipher, glyph, plain } from '../decrypt-data.js';
import { addClass, must, q, removeClass } from '../dom.js';
import { timeline } from '../state.js';
import { setPhase } from '../stepper.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** How many bytes of the file fly through the program. */
const FLYING = 8;

/** How many bytes of secret.enc the picture shows. */
const SHOWN = 20;

/** Number of functions in weakcrypt.exe (`make functions`); one dot each, in address order. */
const FUNCTIONS = 69;

/** The functions that already have a name, as [first, last] positions in that list. */
const NAMED = [
	[24, 24],
	[40, 41],
	[44, 68],
];

/** Positions of FUN_140001000 (main) and FUN_140001130 (weak_encrypt) in that list. */
const MAIN = 0;
/** See MAIN. */
const TARGET = 1;

/** A byte as two hex digits.
 * @param {number} b
 * @returns {string} */
const hex = (b) => b.toString(16).padStart(2, '0');

/** Draws the parts of the scenes that come from data.
 * @returns {void} */
export function buildScenes() {
	// only the bytes that fly are readable: the decrypt slide reveals the rest
	const text = plain.join('').trim();
	must(document, '.enc-scene .plain-text').textContent =
		text.slice(0, FLYING) + text.slice(FLYING).replace(/\S/g, '•');
	must(document, '.enc-scene .cipher-text').innerHTML = cipher
		.slice(0, SHOWN)
		.map((b) => `<span>${hex(b)}</span>`)
		.concat('<span>…</span>') // the file goes on
		.join('');
	const dots = must(document, '.dots');
	for (let i = 0; i < FUNCTIONS; i++) {
		const dot = document.createElement('i');
		dot.classList.add('out');
		if (NAMED.some(([from, to]) => i >= from && i <= to)) {
			dot.classList.add('named');
		}
		if (i === TARGET) {
			dot.classList.add('hit');
		}
		if (i === MAIN) {
			dot.classList.add('caller');
		}
		dots.append(dot);
	}
}

/** @type {Record<string, SlideAnim>} */
export const sceneAnims = {
	/** Letters leave secret.txt, go through weak_encrypt and arrive in secret.enc as other bytes. */
	encrypt(s) {
		const tl = timeline();
		const scene = must(s, '.enc-scene');
		const machine = must(scene, '.machine');
		const cells = q(scene, '.cipher-text span');
		const [from, to] = [must(scene, '.doc.in'), must(scene, '.doc.enc')];
		for (const old of q(scene, '.tok')) {
			old.remove();
		}
		tl.from(q(s, 'h2'), { y: -20, autoAlpha: 0, duration: 0.4 })
			.from([from, machine, to], { y: 40, autoAlpha: 0, duration: 0.45, stagger: 0.15 })
			.from(q(scene, '.pipe'), { scaleX: 0, duration: 0.3 })
			.set(cells, { autoAlpha: 0 }, 0)
			.set(q(scene, '.seal'), { autoAlpha: 0 }, 0);
		const start = from.offsetLeft + from.offsetWidth - 30;
		const middle = machine.offsetLeft + machine.offsetWidth / 2 - 30;
		const end = to.offsetLeft - 30;
		tl.addLabel('go');
		for (let i = 0; i < FLYING; i++) {
			const tok = document.createElement('span');
			tok.className = 'tok';
			tok.textContent = glyph(plain[i]);
			scene.append(tok);
			const at = `go+=${i * 0.32}`;
			tl.set(tok, { x: start }, 0)
				.to(tok, { autoAlpha: 1, duration: 0.1 }, at)
				.to(tok, { x: middle, duration: 0.6, ease: 'power1.in' }, '<')
				.add(() => {
					tok.textContent = hex(cipher[i]);
					tok.classList.add('scrambled');
				})
				.to(machine, { scale: 1.04, duration: 0.08, yoyo: true, repeat: 1 }, '<')
				.to(tok, { x: end, duration: 0.6, ease: 'power1.out' }, '<')
				.to(tok, { autoAlpha: 0, duration: 0.1 })
				.to(cells[i], { autoAlpha: 1, duration: 0.15 }, '<');
		}
		tl.to(cells.slice(FLYING), { autoAlpha: 1, duration: 0.1, stagger: 0.04 })
			.fromTo(
				q(scene, '.seal'),
				{ scale: 2, autoAlpha: 0 },
				{ scale: 1, autoAlpha: 1, duration: 0.4, ease: 'back.out(2)' }
			)
			.from(q(s, '.bullets li,.muted'), { x: -40, autoAlpha: 0, duration: 0.4, stagger: 0.2 });
	},
	/** 69 dots, one per function; each step of the method takes more of them away. */
	haystack(s) {
		setPhase(3);
		const tl = timeline();
		const dots = q(s, '.dots i');
		const counts = q(s, '.counts li');
		const steps = q(s, '.node');
		const arrows = q(s, '.arrow');
		removeClass(dots, 'out');
		const named = dots.filter((d) => d.classList.contains('named'));
		const others = dots.filter((d, i) => !d.classList.contains('named') && i !== TARGET);
		const ring = { scale: 1.5, duration: 0.25, yoyo: true, repeat: 3, ease: 'sine.inOut' };
		/**
		 * Shows one step of the method, with the arrow that leads to it.
		 * @param {number} i
		 */
		const step = (i) => {
			if (i > 0) {
				tl.from(arrows[i - 1], { autoAlpha: 0, duration: 0.2 }, '+=0.5');
			}
			tl.from(steps[i], { x: -40, autoAlpha: 0, duration: 0.4 });
		};
		// the two that matter look like all the others until the method finds them
		tl.add(() => {
			removeClass(dots, 'hit');
			removeClass(dots, 'caller');
		}, 0);
		tl.from(q(s, '.term'), { y: 30, autoAlpha: 0, duration: 0.5 })
			.from(dots, { scale: 0, duration: 0.25, stagger: 0.012, ease: 'back.out(2)' })
			.from(counts[0], { autoAlpha: 0, x: 20, duration: 0.3 });
		step(0);
		tl.add(() => addClass(named, 'out')).from(counts[1], { autoAlpha: 0, x: 20, duration: 0.3 });
		step(1);
		step(2);
		tl.add(() => {
			addClass(others, 'out');
			dots[TARGET].classList.add('hit');
		})
			.from(counts[2], { autoAlpha: 0, x: 20, duration: 0.3 })
			.to(dots[TARGET], ring, '<');
		step(3);
		tl.add(() => dots[MAIN].classList.add('caller')).from(q(s, '.callout'), {
			y: 20,
			autoAlpha: 0,
			duration: 0.5,
		});
	},
	/** The agent loop: a ball carries the question round, one lap per phase, faster each time. */
	loop(s) {
		const tl = timeline();
		const ball = must(s, '.loop-ball');
		const nodes = q(s, '.node');
		const centers = nodes.map((n) => n.offsetLeft + n.offsetWidth / 2);
		const edge = nodes[0].offsetTop + nodes[0].offsetHeight;
		const mid = nodes[0].offsetTop + nodes[0].offsetHeight / 2;
		const low = edge + 44; // the straight part of the return line
		removeClass(nodes, 'lit');
		/**
		 * Lights up one box and turns the others off.
		 * @param {number} i
		 */
		const light = (i) => () => {
			nodes.forEach((n, k) => {
				n.classList.toggle('lit', k === i);
			});
		};
		/**
		 * Sends the ball over the arrow between two boxes; it is hidden while it is inside a box.
		 * @param {number} i  the box it leaves
		 * @param {number} d  seconds
		 */
		const hop = (i, d) => {
			const a = nodes[i].offsetLeft + nodes[i].offsetWidth;
			tl.set(ball, { x: a, y: mid, autoAlpha: 1 })
				.to(ball, { x: nodes[i + 1].offsetLeft, duration: d, ease: 'none' })
				.set(ball, { autoAlpha: 0 })
				.add(light(i + 1));
		};
		tl.from(q(s, '.node,.arrow'), { x: -60, autoAlpha: 0, duration: 0.4, stagger: 0.12 })
			.from(q(s, '.loop-back'), { autoAlpha: 0, duration: 0.4 })
			.add(light(0));
		hop(0, 0.5);
		for (let phase = 1; phase <= 6; phase++) {
			const d = [0.5, 0.35, 0.2, 0.14, 0.14, 0.14][phase - 1];
			if (phase === 2) {
				tl.addLabel('notes'); // the loop is clear by now: the notes come in while it goes on
			}
			tl.add(() => setPhase(phase));
			tl.to({}, { duration: d });
			hop(1, d);
			tl.to({}, { duration: d });
			hop(2, d);
			tl.to({}, { duration: d });
			if (phase < 6) {
				tl.set(ball, { x: centers[3], y: edge, autoAlpha: 1 })
					.to(ball, { y: low, duration: d / 2, ease: 'none' })
					.to(ball, { x: centers[1], duration: d * 2, ease: 'none' })
					.to(ball, { y: edge, duration: d / 2, ease: 'none' })
					.set(ball, { autoAlpha: 0 })
					.add(light(1));
			}
		}
		tl.add(() => removeClass(nodes, 'lit'), '+=0.4')
			.from(q(s, '.bullets li'), { x: -40, autoAlpha: 0, duration: 0.35, stagger: 0.3 }, 'notes')
			.from(q(s, '.callout'), { y: 20, autoAlpha: 0, duration: 0.5 });
	},
};
