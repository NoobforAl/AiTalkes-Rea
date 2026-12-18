# CLAUDE.md

A reveal.js talk, "Reverse Engineering with AI": manual analysis with Ghidra vs an agent driving Ghidra through REA.
Layout and `make` tasks: see README.md (`make help` lists every target). Design rules: DESIGN.md.

## The slides must match a real terminal

Every command and output shown on a slide must be what `make ...` prints when run from the repo root. When the
samples or the tooling change:

1. `make targets` copies binaries into `targets/`; the slides always use `T=targets/<dir>/<file>` paths, never a
   bare file name (`make info T=weakcrypt.exe` fails).
2. `make record` re-runs Ghidra and REA and rewrites `deck/casts/{manual,agent,graph,mini}.json`. Run
   `make fix` afterwards (the recorder writes 1-space JSON; Biome wants tabs).
3. Static copies of output are not regenerated: update them by hand. They live in `deck/index.html` (recon,
   functions, disassembly, decompile, hard sample, the code of `agent/mini-rea.mjs` and of REA 7.2.0), `deck/js/config.js` (the typed commands),
   `deck/js/decrypt-data.js` (the bytes of `sample/easy/secret.enc`), `deck/js/anims/agentgui.js` (the evidence_id from
   `casts/agent.json`) and `deck/js/anims/scenes.js` (which of the 69
   functions have a name). After editing `secret.txt`, run the existing `weakcrypt.exe` in `sample/easy/` and `touch` it;
   otherwise `make targets` rebuilds it.
4. Rebuilding `sample/easy/weakcrypt.exe` (clang) can move string addresses and the function count. Check
   `make strings` / `make functions` against the slides after a rebuild; `0x140001130` (weak_encrypt) is stable
   so far but depends on the compiler.
5. Show the whole output. `make record` runs the real `make` commands and keeps every line (the Makefile hides the
   `node scripts/...` echo with `@`). If something cannot fit (REA's ~100-line report), put a `⋮ N lines` marker exactly
   where lines are missing, also in static copies; a cast step with markers has `"trimmed": true`.
6. File paths on the slides (`class="src-link"`) open their code from `deck/casts/sources.json`. Run `make sources` after
   changing `weakcrypt.c`, `todo.c` or `agent/mini-rea.mjs`. REA's code comes from the `rea-agents-7.2.0` tag in `rea/`.

## Environment gotchas

- The agent gets REA from REA's own setup (`npx rea-agents setup`, or `make rea-setup` for our Ghidra) and calls REA's
  tools directly. No `.mcp.json`, and the prompts never send it to `make` or our scripts; `agent/mini-rea.mjs` is only
  an example on the slides.

- Ghidra 12.2 and REA 7.2.0 are pinned together; Ghidra needs a full JDK 21+. `scripts/rea.mjs` falls back to REA 6.8.0
  when the installed Ghidra is older than 12.2.
- The counts on the slides come from Ghidra 12.2 with the Kaiju and GolangAnalyzer extensions (`GHIDRA_INSTALL_DIR`).
  Plain Ghidra 12.2 gives 68 functions (27 named) for weakcrypt.exe instead of 69 (28), and no names for vault-go.
- Ghidra 12.2 misses `main` (0x401930) in sample/hard/vault; `ReaDump.java` creates the function on demand.
- REA reads `JAVA_HOME`. `scripts/jdk.mjs` points it at the JDK 21+ on PATH when `JAVA_HOME` is a JRE or older;
  any new script that starts REA should call `useJdk21(env)`.
- On Windows the Makefile runs under cmd.exe; npx and analyzeHeadless are started through cmd.exe by the scripts.
- First Ghidra run on a binary analyzes it (minutes for the static Go/Rust/hard samples); later runs use
  `ghidra-cache/`.

## Checks

- `make lint` (Biome: no ternaries, single quotes in JS, double quotes in CSS) and `make typecheck` (JSDoc + tsc).
- `make test-prompts-dry` checks prompts/ against the targets and answer keys for free; `make test-prompts` costs
  tokens.
- `solution/` holds spoilers; prompts tell the agent not to read it.
