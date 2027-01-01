PORT ?= 8080

# Defaults for the analysis targets. Override on the command line: make decompile T=targets/hard/vault F=FUN_00401930
T ?= targets/easy/weakcrypt.exe
F ?=
Q ?=
A ?=
HEX ?=
C ?=

# On Windows, don't let make pick up bash (it can resolve to the WSL launcher); use cmd.exe.
ifeq ($(OS),Windows_NT)
SHELL := cmd.exe
.SHELLFLAGS := /C
RM_MODULES = if exist deck\node_modules rmdir /s /q deck\node_modules
TODO_BIN = sample/todo/todo.exe
TODO_HIDDEN_BIN = sample/todo/todo_hidden.exe
# make targets (and so make ghidra-easy, ghidra-todo) first rebuilds a Windows sample whose source is newer than its
# .exe: built and run once, never again until the source changes, so the Ghidra window always shows the latest build.
# Elsewhere the committed .exe files are used as they are (a Linux build would be an ELF, not the PE the deck shows).
SAMPLE_BINS = sample/easy/weakcrypt.exe sample/todo/todo.exe sample/todo/todo_hidden.exe
else
RM_MODULES = rm -rf deck/node_modules
TODO_BIN = sample/todo/todo
TODO_HIDDEN_BIN = sample/todo/todo_hidden
SAMPLE_BINS =
endif

EASY_BIN = sample/easy/weakcrypt.exe

GHIDRA = node scripts/ghidra.mjs
BIOME = npx -y @biomejs/biome@2.6.12
TSC = npx -y -p typescript@7 tsc

.PHONY: help dev install lint typecheck fix sample record sources clean ghidra ghidra-gui ghidra-easy ghidra-todo ghidra-hard ghidra-hard-upx ghidra-go ghidra-rust mini-agent rea-doctor rea-decompile rea-setup targets info strings functions disasm decompile cfg xrefs search entropy triage shell todo todo-hidden hard hard-go hard-rust hard-all test-prompts test-prompts-dry test-prompt

help:
	@echo Slides:
	@echo   make dev        serve the slides and open them in your browser on PORT=$(PORT)
	@echo   make install    install deck dependencies
	@echo   make record     re-record the Ghidra and REA sessions into deck/casts
	@echo   make sources    refresh the code shown when you click a file path on a slide
	@echo   make lint       check formatting and lint rules with Biome, changes nothing
	@echo   make typecheck  check the JSDoc types in deck/js with tsc, changes nothing
	@echo   make fix        apply Biome formatting and safe lint fixes in place
	@echo   make clean      remove deck/node_modules, agent/node_modules, targets/, ghidra-cache/, ghidra-projects/, ghidra-settings/ and test-results/. tools/ keeps Ghidra
	@echo Analysis with Ghidra - headless, needs a JDK 21 or newer on PATH:
	@echo   make ghidra     download Ghidra into tools/, once, or set GHIDRA_INSTALL_DIR
	@echo Ghidra window - one project per app, imported and analyzed the first time, then reopened with your notes:
	@echo   make ghidra-easy   weakcrypt.exe          make ghidra-todo   todo.exe, the SQLite todo app
	@echo   make ghidra-hard   vault                  make ghidra-hard-upx   vault.upx
	@echo   make ghidra-go     vault-go               make ghidra-rust   vault-rs
	@echo   make ghidra-gui T=targets/...             any binary (needs make targets first)
	@echo   make rea-doctor check that REA can use that Ghidra
	@echo   make rea-decompile T=...  F=0x140001130  what the agent calls: REA decompiles one function through Ghidra
	@echo   make mini-agent  our own small MCP server, agent/mini-rea.mjs, solving weakcrypt without an LLM. Needs make targets first
	@echo   make rea-setup  REA's own setup for your coding agents, adds the MCP connection and the REA skill
	@echo   make targets    on Windows rebuild a sample whose source changed, then copy the binaries and ciphertext to targets/
	@echo   make info       T=targets/easy/weakcrypt.exe     format, architecture, sections, entry point
	@echo   make strings    T=...  Q=a,b,c                   defined strings, optionally filtered
	@echo   make functions  T=...  Q=a,b,c or Q=top:20      function list, filtered or the 20 largest
	@echo   make disasm     T=...  F=FUN_140001130           disassembly of one function, by name or 0xADDRESS
	@echo   make decompile  T=...  F=FUN_140001130           decompiler output in C of one function
	@echo   make cfg        T=...  F=FUN_140001130           basic blocks of one function as JSON
	@echo   make xrefs      T=...  A=0x140003000             who references an address or function
	@echo   make search     T=...  HEX=4883ec28              byte pattern search
	@echo   make entropy    T=...                            Shannon entropy of the file
	@echo   make triage     T=...                            entropy, info and the 10 largest functions
	@echo Linux tools in Docker, needs Docker running:
	@echo   make shell      bash with file, strings, objdump, readelf, gdb, radare2, upx ... - opens in targets/, read-only
	@echo   make shell C="recon easy/weakcrypt.exe"   run one command and exit
	@echo Samples:
	@echo   make sample     build sample/easy/weakcrypt.exe and run it once to write secret.enc, needs clang
	@echo   make todo       build sample/todo/todo.exe, the SQLite todo app, needs clang on Windows or cc + libsqlite3 on Linux
	@echo   make todo-hidden  build sample/todo/todo_hidden.exe, todo with its SQL schema hidden from `strings`
	@echo   make hard       rebuild the hard C sample, Linux only, needs gcc and upx
	@echo   make hard-go    rebuild the Go sample, Linux only, needs go
	@echo   make hard-rust  rebuild the Rust sample, Linux only, needs cargo
	@echo   make hard-all   all three
	@echo Prompts:
	@echo   make test-prompts-dry   check every prompt in prompts/ against targets and answer keys, free
	@echo   make test-prompts       run EVERY prompt through Claude Code and grade the answers, costs tokens, BUDGET=5 TIMEOUT=30 ONLY=easy,hard-go
	@echo   make test-prompt P=hard-go   run one prompt

dev: deck/node_modules
	cd deck && npx -y http-server -p $(PORT) -c-1 -o /index.html .

install deck/node_modules: deck/package.json
	cd deck && npm install --no-audit --no-fund

ghidra:
	$(GHIDRA) install

ghidra-gui:
	$(GHIDRA) gui $(T)

ghidra-easy: targets
	$(GHIDRA) gui targets/easy/weakcrypt.exe

ghidra-todo: targets
	$(GHIDRA) gui targets/todo/todo.exe

ghidra-hard: targets
	$(GHIDRA) gui targets/hard/vault

ghidra-hard-upx: targets
	$(GHIDRA) gui targets/hard/vault.upx

ghidra-go: targets
	$(GHIDRA) gui targets/go/vault-go

ghidra-rust: targets
	$(GHIDRA) gui targets/rust/vault-rs

rea-doctor:
	node scripts/rea.mjs doctor --provider ghidra

rea-decompile:
	@node scripts/rea.mjs decompile $(T) $(F) --provider ghidra

rea-setup:
	node scripts/rea.mjs setup

agent/node_modules: agent/package.json
	cd agent && npm install --no-audit --no-fund
	@node -e "const t=new Date(); require('fs').utimesSync('agent/node_modules', t, t)"

mini-agent: agent/node_modules
	@node agent/ask.mjs

targets: $(SAMPLE_BINS)
	node scripts/targets.mjs

info:
	@$(GHIDRA) info $(T)

strings:
	@$(GHIDRA) strings $(T) $(Q)

functions:
	@$(GHIDRA) functions $(T) $(Q)

disasm:
	@$(GHIDRA) disasm $(T) $(F)

decompile:
	@$(GHIDRA) decompile $(T) $(F)

cfg:
	@$(GHIDRA) cfg $(T) $(F)

xrefs:
	@$(GHIDRA) xrefs $(T) $(A)

search:
	@$(GHIDRA) search $(T) $(HEX)

entropy:
	@$(GHIDRA) entropy $(T)

triage:
	@$(GHIDRA) entropy $(T)
	@$(GHIDRA) info $(T)
	@$(GHIDRA) functions $(T) top:10

shell:
	@node scripts/shell.mjs $(if $(C),"$(C)")

sample: $(EASY_BIN)

$(EASY_BIN): sample/easy/weakcrypt.c sample/easy/secret.txt
	node scripts/build-samples.mjs easy

record: agent/node_modules
	node scripts/record.mjs

sources:
	node scripts/sources.mjs

lint:
	$(BIOME) check .

typecheck: deck/node_modules
	$(TSC) -p deck/jsconfig.json

fix:
	$(BIOME) check --write .

todo: $(TODO_BIN)

$(TODO_BIN): sample/todo/todo.c
	node scripts/build-samples.mjs todo

todo-hidden: $(TODO_HIDDEN_BIN)

$(TODO_HIDDEN_BIN): sample/todo/todo_hidden_sql.c
	node scripts/build-samples.mjs todo-hidden

hard:
	node scripts/build-samples.mjs hard

hard-go:
	node scripts/build-samples.mjs hard-go

hard-rust:
	node scripts/build-samples.mjs hard-rust

hard-all:
	node scripts/build-samples.mjs all

clean:
	$(RM_MODULES)
	node -e "for (const d of ['agent/node_modules','ghidra-cache','ghidra-projects','ghidra-settings','targets','test-results']) require('fs').rmSync(d,{recursive:true,force:true})"

test-prompts-dry:
	node scripts/test-prompts.mjs --dry

test-prompts:
	node scripts/test-prompts.mjs $(if $(ONLY),--only $(ONLY)) $(if $(BUDGET),--budget $(BUDGET)) $(if $(TIMEOUT),--timeout $(TIMEOUT))

test-prompt:
	node scripts/test-prompts.mjs --only $(P) $(if $(BUDGET),--budget $(BUDGET)) $(if $(TIMEOUT),--timeout $(TIMEOUT))
