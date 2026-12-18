/* Shared JSDoc types (checked with `make typecheck`). This file has no runtime code. */

/** A GSAP timeline. @typedef {ReturnType<typeof import('gsap').gsap.timeline>} Timeline */

/** One recorded command in a cast (deck/casts/manual.json, agent.json). @typedef {object} CastStep
 * @property {string} label  phase name, e.g. "Disassemble" or "Decompile"
 * @property {number} phase  stepper phase (1-6) this step belongs to
 * @property {string} cmd    the command that was run
 * @property {number} ms     how long it took
 * @property {string[]} lines  the output; a "⋮ N lines" entry stands for lines left out
 * @property {boolean} trimmed  true when the output was cut
 */

/** A recorded terminal session. @typedef {object} Cast
 * @property {string} tool
 * @property {string} [provider]
 * @property {string} recordedAt  ISO timestamp
 * @property {string} target
 * @property {CastStep[]} steps
 */

/** @typedef {{ addr: string, text: string, hot?: boolean }} GraphIns  one instruction in a block */

/** A basic block. `jump` is the taken branch, `fail` the fall-through. @typedef {object} GraphBlock
 * @property {string} addr
 * @property {string} [jump]
 * @property {string | null} [fail]
 * @property {GraphIns[]} ins
 */

/** deck/casts/graph.json @typedef {{ blocks: GraphBlock[] }} GraphData */

/** Code shown in the popup. `hot` lists the lines the slide quotes, e.g. "12-18,30". @typedef {object} SourceFile
 * @property {string} path
 * @property {string} lang  "c" or "js" (also TypeScript and Java)
 * @property {string} hot
 * @property {string} [version]  set for code that is not from this repository
 * @property {string} [url]
 * @property {{ start: number, text: string }[]} parts  `start` is the number of the first line
 */

/** deck/casts/sources.json @typedef {{ reaLicense: string, files: Record<string, SourceFile> }} SourceData */

/** The loop roles a block can play. @typedef {'entry' | 'head' | 'body' | 'exit'} GraphRole */

/** What renderGraph returns: the pieces to animate. @typedef {object} RenderedGraph
 * @property {HTMLElement[]} nodes
 * @property {Record<GraphRole, HTMLElement>} nodeMap
 * @property {SVGPathElement[]} edges  entry->head, false, true, back
 * @property {HTMLElement[]} labels    false, true, back
 * @property {HTMLElement[]} hot       the highlighted instruction lines
 */

/** Builds one slide's timeline on `state.tl`. @typedef {(slide: HTMLElement) => void} SlideAnim */

/** The parts of Reveal's API this deck uses (Reveal is a global from a classic <script> tag).
 * @typedef {object} RevealDeck
 * @property {() => void} initialize
 * @property {(type: string, cb: (e: { currentSlide: HTMLElement }) => void) => void} on
 * @property {() => HTMLElement[]} getSlides
 * @property {() => number} getTotalSlides
 * @property {() => number} getScale
 * @property {() => void} layout
 * @property {(keyCode: number) => void} triggerKey  a key from the speaker view (S)
 */

export {};
