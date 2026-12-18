# Reverse Engineering with AI — Slides

```
DESIGN.md        Design system
PRESENTATION.md  Talk outline (sample/draft) and notes for the code
Makefile         every task: slides, Ghidra analysis, sample builds, prompt tests (run `make help`)
scripts/         ghidra.mjs (Ghidra headless driver) + ghidra/ReaDump.java (its Ghidra script), record.mjs,
                 targets.mjs, build-samples.mjs, rea.mjs (runs the REA command line for make), test-prompts.mjs
sample/          weakcrypt.c  simple sample (XOR + 7, fixed key, fixed file names)
sample/todo/     todo.c       easy sample #2, C + SQLite todo app: recover the schema, find two bugs
sample/hard/     vault.c      hard sample, C (stripped, static, encrypted key, anti-debug, decoys, UPX build)
sample/hard-go/  main.go      hard sample, Go (Go runtime, pclntab, goroutines, SHA-256 KDF + Feistel, decoys, anti-debug)
sample/hard-rust/ src/main.rs hard sample, Rust (LTO, compile-time key, modified ChaCha, decoys, anti-debug)
agent/           mini-rea.mjs (our own small MCP server, four tools) + ask.mjs (a client that uses it without an LLM)
prompts/         easy.md, easy-todo.md, hard.md, hard-go.md, hard-rust.md  (prompts for Claude)
solution/        answers to every sample (spoilers; read solution/README.md first, and try the samples yourself; the prompts tell the agent not to read them)
docker/          image with Linux analysis tools for `make shell`
deck/            the slides (reveal.js + GSAP, left-to-right)
```

Everything runs from `make`. Docker is optional, only for the Linux shell (`make shell`). You need `make`, Node 22+ and, for the analysis, a JDK 21+ (Ghidra's requirement).

## Run the slides

```bash
make install       # first time only
make dev           # http://localhost:8080
```

- `?print-pdf` → PDF export (use the browser's Print; no animations)
- `?static` → no animations
- `?end` → every animation at its final frame (for debugging)
- Arrow keys / `Esc` (overview) / `F` (fullscreen)
- `S` → speaker view in a new window, for a second monitor: this slide, the next one and a timer. Keys pressed there
  drive the main window, step by step on the agent and recording slides.

## Analyze a binary with Ghidra

```bash
make ghidra                                  # once: downloads Ghidra 12.2 into tools/ (or set GHIDRA_INSTALL_DIR)
make targets                                 # copies only the binaries and ciphertext to targets/ (no sources, no plaintext)

make info      T=targets/easy/weakcrypt.exe  # format, architecture, sections, entry point, function counts
make strings   T=targets/easy/weakcrypt.exe Q=s3cr3t,secret
make functions T=targets/easy/weakcrypt.exe Q=main,140001130     # or Q=top:20 for the 20 largest
make disasm    T=targets/easy/weakcrypt.exe F=FUN_140001130       # name or 0xADDRESS
make decompile T=targets/easy/weakcrypt.exe F=FUN_140001130       # Ghidra's decompiler, C output
make cfg       T=targets/easy/weakcrypt.exe F=FUN_140001130       # basic blocks as JSON
make xrefs     T=targets/hard/vault A=0x00401930                  # what references an address or function
make search    T=targets/hard/vault HEX=4883ec28                  # byte pattern
make entropy   T=targets/hard/vault.upx                            # Shannon entropy of the file
make triage    T=targets/hard/vault                                # entropy + info + the 10 largest functions
```

Under the hood `scripts/ghidra.mjs` runs `analyzeHeadless` with `scripts/ghidra/ReaDump.java`. The first run on a binary
imports and analyzes it (seconds for the PE, minutes for the static Go binary); the analyzed program is cached in
`ghidra-cache/`, so every later command on that binary is fast. `GHIDRA_VERBOSE=1` prints Ghidra's full log.
`make clean` removes the cache (not `tools/`).

## Linux tools in Docker

```bash
make shell                                   # bash inside targets/, with the tools below
make shell C="recon easy/weakcrypt.exe"      # one command, then exit
make shell C="xrefs easy/weakcrypt.exe S3cr3t"   # which code uses that string
```

Needs Docker running; the first call builds the image (`docker/Dockerfile`). Inside are `file`, `strings`, `xxd`, `readelf`,
`objdump`, `nm`, `checksec`, `binwalk`, `exiftool`, `yara`, `upx`, `radare2`, `gdb`, `strace`, `ltrace` and Python with
`pefile` and `pyelftools`. `recon <file>` prints a first look, `straddr <file> [text]` lists strings with their address (not only the file offset),
`xrefs <file> <0xADDR | text>` shows which code uses an address, a function or a string, and `cheat` lists example commands.

`targets/` is mounted read-only at `/targets`. Save files in `/work`, which is `analysis/linux/` here. The container has no
network and runs as a normal user.

## Ghidra window, readable on a projector

```bash
make ghidra-easy        # weakcrypt.exe
make ghidra-todo        # todo.exe, the SQLite todo app
make ghidra-hard        # vault           make ghidra-hard-upx   # vault.upx
make ghidra-go          # vault-go        make ghidra-rust       # vault-rs
make ghidra-gui T=targets/easy/secret.enc    # any file in targets/
```

Each command opens the real Ghidra GUI **with the program already open in the CodeBrowser** (listing and decompiler),
no file dialogs. The first time per app it imports and analyzes the binary into its own project,
`ghidra-projects/<name>`; after that it reopens the project, so your renames and comments are still there.
(`make clean` deletes `ghidra-projects/`, and with it your notes.)

The window uses its own settings (`ghidra-settings/`), so your own Ghidra setup is not touched: a high-contrast
light theme (black text, darker comment and label colors), big bold monospaced listing and decompiler fonts, and
a 1.25x UI scale for menus and icons. `GHIDRA_UI_SCALE=1.5 make ghidra-easy` makes everything bigger. The theme is
`THEME` in `scripts/ghidra.mjs`; change it there, or in Ghidra under Edit > Theme. If no window opens, read
`ghidra-settings/launch.log`. The launcher needs a JDK with `javac` and `jar` (it builds `scripts/ghidra/OpenGui.java`
into a tiny Ghidra module on first use) and a repository path without spaces.

To use your own Ghidra window instead, start `tools/ghidra_*/ghidraRun` (or `.bat`) and import any file from `targets/`.

## REA in Claude Code

REA is [github.com/morluto/rea](https://github.com/morluto/rea), the project this talk is about; the `rea-agents` npm package is
built from that repository (`npm view rea-agents repository`).

The agent gets REA from REA's own setup, as on the slides, and calls REA's tools directly: no script of ours sits between
the agent and REA. This follows the [REA get-started guide](https://rea.tools/get-started/) (Node 22.23.4+/24.22.1+/26.12.1+,
Ghidra as the provider):

```bash
npx rea-agents setup    # REA's own installer: adds its MCP connection AND the REA investigation skill to the agents
                        #   you pick (shows a plan, backs up your config, asks first). Then restart the agent.
npx rea-agents doctor   # is Ghidra ready for REA?
```

Setup can save the path of an existing Ghidra. To give it the Ghidra that `make ghidra` installed (REA 7.2.0 needs Ghidra
12.2 or newer, which is why the installer is pinned to 12.2), run the same commands through make, which sets
`GHIDRA_INSTALL_DIR` and a JDK 21+ first:

```bash
make rea-setup     # = rea setup
make rea-doctor    # = rea doctor --provider ghidra
```

`scripts/rea.mjs` only runs the REA command line for these targets, `make rea-decompile` and `make record`.

## mini-rea: a small agent toolset of our own

```bash
make mini-agent    # agent/ask.mjs solves weakcrypt.exe through agent/mini-rea.mjs; no LLM, no tokens
claude mcp add mini-rea -- node agent/mini-rea.mjs   # give the same tools to Claude Code
```

`agent/mini-rea.mjs` is an MCP server on top of `scripts/ghidra.mjs`. It only reads files in `targets/`, and every result
carries an `evidence_id` (a hash of the file, the question and the answer). To build one for another kind of program,
replace the engine and `try_decrypt`. Needs `make targets` and Ghidra.

## Prompts and how they are tested

`prompts/easy.md`, `easy-todo.md`, `hard.md`, `hard-go.md`, `hard-rust.md` are written for an agent that uses the REA MCP
server (Ghidra as its engine) and nothing else, and reads only `targets/`. `easy-todo.md` is a different kind
of task: a small C todo app that stores its data in SQLite, and the job is to recover the database schema and find the
bugs. Spoilers (see `solution/README.md` for how to learn with them): `solution/easy/ANSWER.md`, `python solution/easy/solve.py`, `solution/todo/ANSWER.md`, and an `ANSWER.md` plus `solve.py` in `solution/hard`, `solution/hard-go` and
`solution/hard-rust`.

```bash
make test-prompts-dry              # free: every prompt has existing targets and an answer key
make test-prompts                  # runs EVERY prompt through Claude Code and grades the answers
make test-prompt P=hard-go         # one prompt
make test-prompts ONLY=easy,hard BUDGET=3 TIMEOUT=20
```

Each prompt is sent to `claude -p` with the REA server that REA's setup registered for Claude Code, permission to run Python
and to write its own scripts, and no read access to `sample/` or `solution/`. A prompt passes when the answer contains the exact plaintext
(read from `sample/**/secret.txt` by the grader) and names the algorithm (for `easy-todo`: the schema and both bugs) (see `SPECS` in `scripts/test-prompts.mjs`).
Results go to `test-results/<prompt>.md` and `test-results/summary.md`. Every prompt is a full agent session, so a
complete run costs tokens (default cap $5 per prompt). Needs Ghidra and a JDK.

## Recorded sessions

```bash
make sources       # scripts/sources.mjs → deck/casts/sources.json, the code behind the clickable file paths on the slides
make record        # node scripts/record.mjs → deck/casts/manual.json, graph.json, agent.json, mini.json
```

The "Recording" slides play these files back: the output and run times are real, and the typing is replayed.
`manual.json` and `graph.json` come from Ghidra (`make ghidra` first). `agent.json` comes from REA with its Ghidra
provider (`rea decompile ... --provider ghidra`), so both recordings use the same Ghidra.
`mini.json` is `make mini-agent`.

## Rebuild the samples

```bash
make sample        # sample/easy/weakcrypt.exe with clang (any OS; the address 0x140001130 depends on the compiler)
make todo          # sample/todo/todo.exe (todo on Linux): clang + the SDK's winsqlite3.lib on Windows, cc + libsqlite3 on Linux
make hard          # Linux only: gcc + upx → sample/hard/vault, vault.upx, secret.enc
make hard-go       # Linux only: go        → sample/hard-go/vault-go, secret.enc
make hard-rust     # Linux only: cargo     → sample/hard-rust/vault-rs, secret.enc
make hard-all      # all three
```

The hard samples are Linux ELF files that must run once to write `secret.enc`, so they build on Linux only
(on Windows use WSL: `wsl make hard-all`). The built files are committed, so you only need this after editing a source.
A rebuild changes addresses: re-run `make record` and re-check the slides that quote them.
The sample programs take no arguments; their file names are fixed (`secret.txt` → `secret.enc`).
