# Prompt: Hard target, Go (`vault-go`, stripped + static Go runtime)

Paste into Claude Code from the repo root. Needs Ghidra (`make ghidra`, once), the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)) from `.mcp.json` (approve it when Claude Code asks; `make rea-doctor` checks it).

```text
You are a reverse engineer. The target is a Go program; Go binaries are hard in their own way. You work with REA,
whose analysis engine is Ghidra, from the repo root.

TARGET
  targets/go/vault-go       stripped, statically linked Go ELF x86-64 (no symbols, no DWARF, -trimpath)
  targets/go/secret.enc     ciphertext produced by vault-go (format: "GOV1" | u32 length | data)

TOOLS - REA first
  The MCP server `rea` (REA, with Ghidra as its analysis engine) is your primary tool. Every REA result is Evidence
  with an evidence_id. Workflow:
    1. open_binary   path = the ABSOLUTE path of the target (REA rejects relative paths; resolve it from the repo
                     root), provider_id = "ghidra". The first open analyzes the file; a big static binary can take minutes.
    2. Look around:  binary_overview, list_segments, list_strings / search_strings, list_procedures / search_procedures,
                     procedure_info, procedure_assembly, procedure_pseudo_code (Ghidra's decompiler), procedure_callers /
                     procedure_callees / procedure_references, xrefs, search_bytes (hex with ?? wildcards), read_bytes.
    3. close_binary when you are done.
  Ghidra names unnamed functions FUN_<address>. Python is available for your own scripts.

CROSS-CHECK - the same Ghidra through make (run from the repo root; use it to confirm what REA tells you, or if REA is
unavailable; every target takes T=<binary>)
  make info T=<binary>                         format, architecture, sections, entry point
  make strings T=<binary> Q=a,b,c              defined strings, optionally filtered
  make functions T=<binary> Q=a,b,c            function list, filtered by name or address (Q=top:20: the 20 largest)
  make disasm T=<binary> F=<name or 0xADDR>    disassembly of one function
  make decompile T=<binary> F=<name or 0xADDR> Ghidra decompiler output (C)
  make xrefs T=<binary> A=<name or 0xADDR>     what references an address or function
  make search T=<binary> HEX=<bytes>           byte pattern search, e.g. an 8-byte constant in little-endian order
  make entropy T=<binary>                      Shannon entropy of the whole file

RULES
  - Binary only. Do NOT open any .go, .txt or solution/ file on the host, and do NOT run the target or start a debugger.
    The program may behave differently when it detects one.
  - Every claim needs evidence: cite the REA evidence_id, or quote the exact make command and the output lines that
    support it.
    Mark guesses as "hypothesis".
  - Tool verdicts are hints, not facts. If the decompiler and the disassembly disagree, the disassembly wins; say so.
  - Analysis of a Go runtime is slow: run each REA call or make target once, save what you need to a file under analysis/, and
    search that file instead of repeating the command.

PHASE 1 - TRIAGE (one line of conclusion for each)
  a. binary_overview and list_strings (or make info and make strings) -> format, linking, stripped? Why is the string output one huge blob in Go binaries?
  b. list_procedures (or make functions) -> how many functions are there, and how many of them are ours? What fraction is the Go runtime?
  c. Does Ghidra name any Go functions here? (binary_overview, or make info: "with a real name".) A stripped Go binary still carries a
     pclntab, listed as the .gopclntab section.

PHASE 2 - FIND THE CODE
  1. Recover function names: locate the pclntab (list_segments gives its address; read the table's header and
     function table with a Python script of your own) and map addresses to names. Which names are `main.*`?
     Which closures does `main.main` create? Then use procedure_assembly / procedure_pseudo_code on those addresses.
  2. Go calling convention: arguments travel in registers (rax, rbx, rcx, rdi, rsi, r8, r9, r10, r11). Strings are
     (pointer, length) pairs, not NUL-terminated. Use this to read call sites. Where the decompiler gets a signature
     wrong, the disassembly wins.
  3. Concurrency: find runtime.newproc / chansend / chanrecv / closechan. What does each goroutine do?
  4. Anti-analysis: is there a check that changes behaviour when traced? What does it read, and what does it change?

PHASE 3 - RECOVER THE ALGORITHM
  - Where does the key material come from? It is not a plain string. How is it stored, decoded and stretched?
  - Which standard primitive is used only as a building block (and which library function is it)?
  - How are round keys produced? What is the block size, the structure of the cipher, the number of rounds?
  - An interface method is called in the round loop: how many implementations exist and how is one selected?
  - How is each block tied to its position, so that blocks can be processed out of order?
  - Which parts are decoys (strings, constants)? Prove each decoy is unused (no xrefs).

PHASE 4 - DECRYPT
  - Re-implement the inverse in Python (analysis/hard_go_decrypt.py) and decrypt targets/go/secret.enc.
  - Sanity-check: the output must be readable text. If it is not, your model of the cipher is wrong; go back.

DELIVERABLES
  - Triage table: step | evidence_id or command | result | was it misleading?
  - The algorithm as pseudo-code plus the recovered key material.
  - The decrypted plaintext.
  - Evidence table: claim | evidence_id or command | confidence, and a list of decoys with the proof they are unused.
  - Two Go-specific tricks an analyst needs that a C analyst does not, and one thing that would make Go harder still.
```

Expected shape of the answer (spoiler-free): a block cipher built on a standard hash used as a key-stretching step,
run by parallel goroutines; the key is never a plain string and a decoy string names the wrong algorithm.
