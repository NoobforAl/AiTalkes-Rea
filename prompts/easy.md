# Prompt: Easy target (`weakcrypt.exe`)

Paste into Claude Code from the repo root. Needs Ghidra 12.2 or newer: if you already have one, set `GHIDRA_INSTALL_DIR` to it and do not download another (`make ghidra` then only checks it); otherwise `make ghidra` downloads it once. Also needs the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)), registered with REA's own setup: `npx rea-agents setup` (`make rea-setup` runs it with the Ghidra from `make ghidra`; `make rea-doctor` checks it).

```text
You are a reverse engineer. You work with REA, whose analysis engine is Ghidra, from the repo root.

TARGET
  targets/easy/weakcrypt.exe     (PE32+ x86-64, not stripped)
  targets/easy/secret.enc        (its output on an unknown input file)

TOOLS - REA only
  The MCP server `rea` (REA, with Ghidra as its analysis engine) is your only analysis tool. Every REA result is Evidence
  with an evidence_id. Workflow:
    1. open_binary   path = the ABSOLUTE path of the target (REA rejects relative paths; resolve it from the repo
                     root), provider_id = "ghidra". The first open analyzes the file; a big static binary can take minutes.
    2. Look around:  binary_overview, list_segments, list_strings / search_strings, list_procedures / search_procedures,
                     procedure_info, procedure_assembly, procedure_pseudo_code (Ghidra's decompiler), procedure_callers /
                     procedure_callees / procedure_references, xrefs, search_bytes (hex with ?? wildcards), read_bytes.
    3. close_binary when you are done.
  Ghidra names unnamed functions FUN_<address>. Python is available for your own scripts.

RULES
  - Ghidra is already installed and REA uses it: never download or install Ghidra. If REA reports that Ghidra is
    missing, stop and say so.
  - Binary only. Do NOT open any .c, .txt or solution/ file on the host, and do NOT run the target.
  - Every claim needs evidence: cite the REA evidence_id that supports it.
  - If something is only a guess, label it "hypothesis" and say what would confirm it.

STEPS (report each one briefly)
  1. Recon: file format, architecture, bitness (binary_overview).
  2. Strings: which strings look like a key, a file name, a status message?
  3. Functions: find main and the function that transforms the buffer (list_procedures; Ghidra names unnamed
     functions FUN_<address>).
  4. Disassemble and decompile that function. Identify: the key bytes, the key length, the loop, the per-byte
     operations. Where the decompiler and the disassembly disagree, the disassembly wins; say so.
  5. Algorithm: write the encryption formula, then the inverse.
  6. Decrypt targets/easy/secret.enc with a small Python script you save as analysis/easy_decrypt.py.

DELIVERABLES
  - Algorithm (one formula) and the recovered key.
  - The decrypted plaintext.
  - A table: claim | evidence_id or command | confidence.
  - One sentence: why is this cipher weak?
```

Expected shape of the answer (spoiler-free): repeating-key XOR plus a constant byte add, key hard-coded in the binary.
