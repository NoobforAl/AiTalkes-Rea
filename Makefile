PORT ?= 8080

# Defaults for the analysis targets. Override on the command line: make decompile T=targets/hard/vault F=FUN_00401930
T ?= targets/easy/weakcrypt.exe
F ?=
Q ?=
A ?=
HEX ?=

# On Windows, don't let make pick up bash (it can resolve to the WSL launcher); use cmd.exe.
ifeq ($(OS),Windows_NT)
SHELL := cmd.exe
.SHELLFLAGS := /C
RM_MODULES = if exist deck\node_modules rmdir /s /q deck\node_modules
else
RM_MODULES = rm -rf deck/node_modules
endif

GHIDRA = node scripts/ghidra.mjs
BIOME = npx -y @biomejs/biome@2.6.9
TSC = npx -y -p typescript@5 tsc

.PHONY: help dev install lint typecheck fix sample record clean ghidra ghidra-gui ghidra-easy ghidra-todo ghidra-hard ghidra-hard-upx ghidra-go ghidra-rust rea-doctor rea-setup targets info strings functions disasm decompile cfg xrefs search entropy triage todo hard hard-go hard-rust hard-all test-prompts test-prompts-dry test-prompt

help:
	@echo Slides:
	@echo   make dev        serve the slides and open them in your browser on PORT=$(PORT)
	@echo   make install    install deck dependencies
	@echo   make record     re-record the Ghidra and REA sessions into deck/casts
	@echo   make lint       check formatting and lint rules with Biome, changes nothing
	@echo   make typecheck  check the JSDoc types in deck/js with tsc, changes nothing
	@echo   make fix        apply Biome formatting and safe lint fixes in place
	@echo   make clean      remove deck/node_modules, targets/, ghidra-cache/, ghidra-projects/, ghidra-settings/ and test-results/. tools/ keeps Ghidra
	@echo Analysis with Ghidra - headless, needs a JDK 21 or newer on PATH:
	@echo   make ghidra     download Ghidra into tools/, once, or set GHIDRA_INSTALL_DIR
	@echo Ghidra window - one project per app, imported and analyzed the first time, then reopened with your notes:
	@echo   make ghidra-easy   weakcrypt.exe          make ghidra-todo   todo.exe, the SQLite todo app
	@echo   make ghidra-hard   vault                  make ghidra-hard-upx   vault.upx
	@echo   make ghidra-go     vault-go               make ghidra-rust   vault-rs
	@echo   make ghidra-gui T=targets/...             any binary (needs make targets first)
	@echo   make rea-doctor check that REA can use that Ghidra
	@echo   make rea-setup  REA's own setup for your coding agents, adds the MCP connection and the REA skill
	@echo   make targets    copy the binaries and ciphertext to targets/, no sources and no plaintext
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
	@echo Samples:
	@echo   make sample     rebuild sample/weakcrypt.exe, needs clang
	@echo   make todo       rebuild sample/todo/todo.exe, the SQLite todo app, needs clang on Windows or cc + libsqlite3 on Linux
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

rea-setup:
	node scripts/rea.mjs setup

targets:
	node scripts/targets.mjs

info:
	$(GHIDRA) info $(T)

strings:
	$(GHIDRA) strings $(T) $(Q)

functions:
	$(GHIDRA) functions $(T) $(Q)

disasm:
	$(GHIDRA) disasm $(T) $(F)

decompile:
	$(GHIDRA) decompile $(T) $(F)

cfg:
	$(GHIDRA) cfg $(T) $(F)

xrefs:
	$(GHIDRA) xrefs $(T) $(A)

search:
	$(GHIDRA) search $(T) $(HEX)

entropy:
	$(GHIDRA) entropy $(T)

triage:
	$(GHIDRA) entropy $(T)
	$(GHIDRA) info $(T)
	$(GHIDRA) functions $(T) top:10

sample:
	cd sample && clang -O0 -D_CRT_SECURE_NO_WARNINGS -fms-runtime-lib=dll -o weakcrypt.exe weakcrypt.c

record:
	node scripts/record.mjs

lint:
	$(BIOME) check .

typecheck: deck/node_modules
	$(TSC) -p deck/jsconfig.json

fix:
	$(BIOME) check --write .

todo:
	node scripts/build-samples.mjs todo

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
	node -e "for (const d of ['ghidra-cache','ghidra-projects','ghidra-settings','targets','test-results']) require('fs').rmSync(d,{recursive:true,force:true})"

test-prompts-dry:
	node scripts/test-prompts.mjs --dry

test-prompts:
	node scripts/test-prompts.mjs $(if $(ONLY),--only $(ONLY)) $(if $(BUDGET),--budget $(BUDGET)) $(if $(TIMEOUT),--timeout $(TIMEOUT))

test-prompt:
	node scripts/test-prompts.mjs --only $(P) $(if $(BUDGET),--budget $(BUDGET)) $(if $(TIMEOUT),--timeout $(TIMEOUT))
