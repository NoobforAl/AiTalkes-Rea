/* All per-slide animations, keyed by a section's `data-anim` attribute. */
import { agentGuiAnims } from './agentgui.js';
import { analysisAnims } from './analysis.js';
import { codeAnims } from './code.js';
import { introAnims } from './intro.js';
import { sceneAnims } from './scenes.js';
import { terminalAnims } from './terminal.js';

/** @typedef {import('../types.js').SlideAnim} SlideAnim */

/** @type {Record<string, SlideAnim>} */
export const anims = {
	...introAnims,
	...codeAnims,
	...terminalAnims,
	...analysisAnims,
	...agentGuiAnims,
	...sceneAnims,
};
