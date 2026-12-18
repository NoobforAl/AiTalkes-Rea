/* Animated 2D "agent GUI": the chat on the left drives REA tool calls on the right, one step at a time.
   The script below is a storyboard: the decompile answer and its evidence_id come from the real REA run in
   deck/casts/agent.json, the other answers from the make output on the manual slides. The presenter presses Space
   to advance, like the recording slides. */
import { gsap } from 'gsap';
import { JUMP_END } from '../config.js';
import { must, q } from '../dom.js';
import { state, timeline } from '../state.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** One beat of the storyboard: a chat line on the left, then a tool card lighting up on the right.
 * @typedef {object} Beat
 * @property {'you' | 'agent'} who
 * @property {string} say            the chat bubble text
 * @property {string} [tool]         the REA tool the agent calls
 * @property {string} [arg]          its argument, shown in the call card
 * @property {string} [result]       the one-line answer that returns
 * @property {string} [ev]           its evidence (id, confidence), when it comes from the real run
 * @property {number} [phase]        the RE progress phase (1..6) this beat reaches */
const STORY = [
	{ who: 'you', say: 'How does targets/easy/weakcrypt.exe encrypt its input?', phase: 1 },
	{
		who: 'agent',
		say: 'First I will see what kind of file it is.',
		tool: 'open_binary',
		arg: 'weakcrypt.exe',
		result: 'PE · x86_64 · 69 functions',
		phase: 1,
	},
	{
		who: 'agent',
		say: 'Let me look for a key-like string.',
		tool: 'search_strings',
		arg: '"S3cr3t"',
		result: '0x140003000  "S3cr3t!"',
		phase: 2,
	},
	{
		who: 'agent',
		say: 'Which code uses that string?',
		tool: 'xrefs',
		arg: '0x140003000',
		result: 'used in FUN_140001130',
		phase: 3,
	},
	{
		who: 'agent',
		say: 'Who calls it? That tells me where the buffer comes from.',
		tool: 'procedure_callers',
		arg: '0x140001130',
		result: 'FUN_140001000 (main) @ 0x140001097',
		phase: 3,
	},
	{
		who: 'agent',
		say: 'I will decompile that function.',
		tool: 'procedure_pseudo_code',
		arg: '0x140001130',
		result: 'buf[i] = (buf[i] ^ "S3cr3t!"[i%7]) + 7;',
		ev: 'ev_c797338a… · observed · real REA run, 2026-12-18',
		phase: 5,
	},
	{
		who: 'agent',
		say: 'Repeating-key XOR, then +7. I will write analysis/easy_decrypt.py to undo it and run it.',
		tool: 'python3',
		arg: 'p = ((c - 7) & 0xFF) ^ key[i % 7]',
		result: '"This is the key, AI can decompile everything"',
		phase: 6,
	},
	{
		who: 'agent',
		say: 'Decrypted. Key "S3cr3t!", evidence ev_c797338a…, plaintext from my script.',
		phase: 6,
	},
];

/** The no-animation state (print / ?static): the whole conversation, with the last tool call shown.
 * @param {HTMLElement} s */
export function agentGuiStatic(s) {
	const chat = must(s, '.gui-chat');
	chat.replaceChildren();
	chat.classList.add('at-end');
	for (const beat of STORY) {
		const bubble = document.createElement('div');
		bubble.className = `gui-msg ${beat.who}`;
		bubble.textContent = beat.say;
		chat.append(bubble);
	}
	const last = STORY.filter((b) => b.tool).at(-1);
	if (last) {
		must(s, '.gui-call').classList.add('on');
		must(s, '.gui-call .gui-tool').textContent = last.tool ?? '';
		must(s, '.gui-call .gui-arg').textContent = last.arg ?? '';
		const r = must(s, '.gui-result');
		must(s, '.gui-result-text').textContent = last.result ?? '';
		must(s, '.gui-ev').textContent = last.ev ?? '';
		r.classList.add('on');
		must(s, '.gui-wire').classList.add('on');
	}
	for (const d of q(s, '.gui-steps .gui-dot')) {
		d.classList.add('on');
	}
}

/** @type {Record<string, SlideAnim>} */
export const agentGuiAnims = {
	/** Plays the storyboard, one beat per key press. */
	agentgui(s) {
		const chat = must(s, '.gui-chat');
		const callCard = must(s, '.gui-call');
		const toolEl = must(s, '.gui-call .gui-tool');
		const argEl = must(s, '.gui-call .gui-arg');
		const resultEl = must(s, '.gui-result');
		const resultTextEl = must(s, '.gui-result-text');
		const evEl = must(s, '.gui-ev');
		const wire = must(s, '.gui-wire');
		const tools = q(s, '.gui-tools .gui-pill');
		/**
		 * Lights the phase strip up to and including phase `n`.
		 * @param {number} n
		 */
		const setPhaseDot = (n) => {
			for (const d of q(s, '.gui-steps .gui-dot')) {
				d.classList.toggle('on', Number(d.dataset.p) <= (n ?? 0));
			}
		};

		// reset to an empty GUI
		chat.replaceChildren();
		chat.classList.remove('at-end');
		callCard.classList.remove('on');
		wire.classList.remove('on');
		resultEl.classList.remove('on');
		toolEl.textContent = '';
		argEl.textContent = '';
		resultTextEl.textContent = '';
		evEl.textContent = '';
		setPhaseDot(0);
		for (const p of tools) {
			p.classList.remove('on');
		}

		let shown = -1;
		/**
		 * Plays one beat: the chat bubble, then the tool call and its result.
		 * @param {number} i  index in STORY
		 */
		const play = (i) => {
			shown = i;
			const beat = STORY[i];
			state.tl?.kill();
			const tl = gsap.timeline();
			state.tl = tl;

			const bubble = document.createElement('div');
			bubble.className = `gui-msg ${beat.who}`;
			bubble.textContent = beat.say;
			chat.append(bubble);
			// keep the latest message in view
			tl.add(() => {
				chat.scrollTop = chat.scrollHeight;
			});
			tl.from(bubble, { autoAlpha: 0, y: 16, duration: 0.4, ease: 'power2.out' });

			if (beat.tool) {
				const pill = tools.find((p) => p.dataset.tool === beat.tool);
				tl.add(() => {
					for (const p of tools) {
						p.classList.toggle('on', p === pill);
					}
					toolEl.textContent = beat.tool ?? '';
					argEl.textContent = beat.arg ?? '';
					resultTextEl.textContent = '';
					evEl.textContent = '';
					callCard.classList.add('on');
					resultEl.classList.remove('on');
				}, '+=0.1');
				tl.fromTo(
					callCard,
					{ scale: 0.96, autoAlpha: 0.4 },
					{ scale: 1, autoAlpha: 1, duration: 0.35 }
				);
				tl.fromTo(wire, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }).add(() =>
					wire.classList.add('on')
				);
				tl.add(() => {
					resultTextEl.textContent = beat.result ?? '';
					evEl.textContent = beat.ev ?? '';
					resultEl.classList.add('on');
				}, '+=0.25');
				tl.from(resultEl, { autoAlpha: 0, x: 20, duration: 0.4 });
			}
			if (beat.phase) {
				tl.add(() => setPhaseDot(beat.phase));
			}
			if (JUMP_END) {
				tl.progress(1);
			}
		};

		timeline(); // claim state.tl so enter() can clear it
		play(0);
		state.advance = () => {
			if (shown + 1 >= STORY.length) {
				return false;
			}
			play(shown + 1);
			return true;
		};
		if (JUMP_END) {
			for (let i = 1; i < STORY.length; i++) {
				play(i);
			}
		}
	},
};
