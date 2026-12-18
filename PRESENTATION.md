# Reverse Engineering: Live Presentation Outline

> **This is a sample outline (draft).** It is the plan for the talk, not final content. The deck in `deck/`
> implements part of it; the **Notes for the code** section at the end says what is done and what is still open.
> Text in `[AGENT: ...]` blocks is an instruction for the coding agent, not slide text.

## 1. Introduction

- Basic definitions: what reverse engineering (RE) is and is not
- Real-world use cases: who does RE and why
  - Malware analysis
  - Vulnerability research
  - Software interoperability
  - Legacy code recovery
  - CTF competitions
- **[AGENT: add 3 to 4 short real-world examples with concrete stories, suitable for one slide each]**

## 2. Tools Used in This Presentation

- **Ghidra** (disassembler, decompiler, graph view of functions and cross-references; also runs headless, so it can be scripted and driven by an agent)
- **REA** (an MCP server that lets an AI agent run the analysis tools)
- Many other tools exist (IDA, Binary Ninja, radare2, Cutter), but we focus on these.

> **[AGENT: confirm the tool names in the original notes ("Rea", "Gidra") match REA and Ghidra, and keep naming consistent in all slides. radare2 is no longer used.]**

## 3. Methodology

**General RE workflow:**

```
Recon -> Static Analysis -> Dynamic Analysis -> Analysis (iterate) -> Validation -> Reporting
```

**Simplified version commonly used in security work:**

```
Recon -> Analysis -> Validation -> Report
```

## 4. Example 1: Simple Cryptographic Program

- Walk through each stage of the workflow on a simple crypto binary (XOR plus a fixed shift).
- Explain the logic step by step.
- Show the **control-flow graph (CFG)** as it appears in Ghidra: basic blocks (hex addresses / assembly)
  connected by jump and branch edges.

> **[AGENT NOTE: The slides already contain a Ghidra-style graph showing relationships between code blocks (by
> address). Generate a matching CFG for this example (e.g., Graphviz/DOT or the Ghidra headless output of `make cfg`) and make sure
> the block addresses in the graph match the actual binary.]**

## 5. Audience Interaction (Q&A)

- Ask the audience questions about what we just analyzed.
- Invite the audience to ask questions.
- **[AGENT: prepare 5 to 6 discussion questions with short answers, e.g., "What operation does this loop perform?",
  "Where is the key stored?"]**

## 6. Example 2: Advanced Code

- Move to a more complex binary (more functions, obfuscation or anti-debugging, stronger crypto).
- Repeat the workflow and compare difficulty with Example 1.

> **[AGENT NOTE: Create a `Makefile` for the demo so each stage can be run live. Suggested targets:**
>
> - `make build`: compile all example binaries
> - `make stage1`: Stage 1 (Recon): `file`, `strings`, `checksec`, etc.
> - `make stage2`: Stage 2 (Static analysis): Ghidra headless commands (`make info`, `make strings`, `make functions`, `make disasm`, `make decompile`)
> - `make stage3`: Stage 3 (Dynamic analysis): gdb debugging
> - `make stage4`: Stage 4 (Validation): confirm the findings (e.g., recover the key or password)
> - `make graph`: generate and show the CFG
> - `make clean`
>
> **Each target should print a clear banner with the stage name before running, and all code comments must be in
> English.]**

---

## Notes for the code

Where this outline meets the repository:

| Outline item                  | Status in the repo                                                                                                                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Example 1 (simple crypto)     | `sample/easy/weakcrypt.c` (repeating-key XOR + 7, hard-coded file names: no CLI arguments); slides "Source 1/2", disassembly, decrypt demo                                                                                 |
| Example 1b (easy, SQLite)     | `sample/todo/todo.c` (todo app, schema in one string, a `strcpy` overflow and SQL injection); on the slides only as the strings example ("A strings dump gives away the logic", "The schema") that opens "Making it harder"; the full walkthrough is in `prompts/easy-todo.md`, answer key `solution/todo/ANSWER.md` |
| Example 2 (advanced code)     | `sample/hard/vault.c` (C), `sample/hard-go/` (Go), `sample/hard-rust/` (Rust): stripped, static, hidden key, anti-debug, decoys                                                                                       |
| Tools                         | The deck uses **Ghidra** (headless, driven by `make`) and **REA** (an MCP server). `make shell` (Docker, with radare2) is an extra, not in the slides                                                                                                              |
| Stage names on the stepper    | Recon, Strings, Functions, Disassemble, Algorithm, Key (`PHASES` in `deck/js/config.js`)                                                                                                                                 |
| Demo `Makefile` stage targets | Partly: `ghidra`, `targets`, `info`, `strings`, `functions`, `disasm`, `decompile`, `cfg`, `xrefs`, `search`, `entropy`, `triage` (see `make help`). No `stage1`..`stage4` banners and no dynamic-analysis target yet |
| CFG / `agf` graph slide       | Done: slide "Step 4: the control-flow graph", drawn from `deck/casts/graph.json` (`make record`)                                                                                                                      |
| Real-world examples          | Done: slide "Who reverse engineers, and why" (4 examples); the "Questions for the room" slide was removed |

Conventions to keep when changing the code:

- **Slides must match the sources.** The C on the "Source 1/2" slides is an excerpt of `sample/easy/weakcrypt.c`. When
  that file changes, update the two `data-lang="c"` blocks in `deck/index.html` by hand and keep the `data-step`
  numbers in step with the bullets beside them.
- **Addresses depend on the build.** Disassembly addresses on the slides (`0x140001177`, `0x140001130`, ...) and the
  recordings in `deck/casts/` come from one particular `weakcrypt.exe`. After rebuilding the sample, run
  `make record` and re-check the slides that quote addresses.
- **Syntax highlighting is automatic.** Code is colored by `deck/js/highlight.js` (C, x86 asm, command output). Mark a
  block with `data-lang="c"` or `data-lang="asm"`; do not add color spans by hand.
- **Animated content must keep its space.** Use `autoAlpha` / `visibility` for reveals, never `display: none`, so the
  layout does not jump (this is why the recording terminals stack their steps in one grid cell).
- **Stepper and footer live in `#chrome`**, a 1920x1080 layer scaled with the slides by `fitChrome()`. Do not make
  them `position: fixed` against the window.
- **Code layout.** `deck/js/app.js` only configures Reveal and wires the events. The rest is split by job: `config.js`
  (switches, replayed commands, phases), `state.js` (the active timeline), `stepper.js`, `casts.js` (recordings and
  the graph data), `decrypt-data.js`, `static-state.js` (the no-animation state), `keys.js` (Space stepping), and
  `anims/` (the per-slide animations, grouped by what they show). Types are JSDoc, shared ones in `types.js`; run
  `make typecheck`. CSS is split into `deck/css/01-base.css` ... `06-extras.css`; the files are loaded in that order
  and later rules override earlier ones, so keep new rules in the file that matches their purpose and do not reorder
  the links.
- **Language and layout:** English only, left-to-right. Code comments in English.
- **Formatting:** run `npx prettier --write .` (config in `.prettierrc.json`). `deck/index.html` is ignored because
  the code blocks are whitespace-sensitive.
- **Prompts are tested.** `make test-prompts-dry` checks every file in `prompts/` against the staged targets and the
  answer keys (`SPECS` in `scripts/test-prompts.mjs`); `make test-prompts` runs them all through Claude Code. When you
  add a prompt or a sample, add its answer key to `SPECS` and list its files in `TARGETS` in `scripts/targets.mjs`.
- **No Docker.** Every task is a `make` target. Ghidra is installed into `tools/` by `make ghidra` and driven by
  `scripts/ghidra.mjs` (a JDK 21+ is the only other requirement).
