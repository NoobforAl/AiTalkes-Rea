# Prompt: Hard target (`vault`, stripped + static + obfuscated)

Paste into Claude Code from the repo root. Needs Ghidra 12.2 or newer: if you already have one, set `GHIDRA_INSTALL_DIR` to it and do not download another (`make ghidra` then only checks it); otherwise `make ghidra` downloads it once. Also needs the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)), registered with REA's own setup: `npx rea-agents setup` (`make rea-setup` runs it with the Ghidra from `make ghidra`; `make rea-doctor` checks it).

```text
You are a reverse engineer. The target is intentionally hard to analyse. You work with REA, whose analysis
engine is Ghidra, from the repo root.

TARGET
  targets/hard/vault        stripped, statically linked ELF x86-64
  targets/hard/vault.upx    the same program packed with UPX
  targets/hard/secret.enc   ciphertext produced by vault (format: "VLT1" | u32 length | data)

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
  - Binary only. Do NOT open any .c, .txt or solution/ file on the host, and do NOT run the target or start a debugger.
    The program may behave differently when it detects one. Static analysis only.
  - Every claim needs evidence: cite the REA evidence_id that supports it.
    Mark guesses as "hypothesis".
  - Tool verdicts are hints, not facts. If the decompiler and the disassembly disagree, the disassembly wins; say so.
  - Analysis of a big static binary is slow: run each REA call once, save what you need to a file under analysis/,
    and search that file instead of repeating the command.

PHASE 1 - TRIAGE (one line of conclusion for each)
  a. binary_overview on vault -> format, linking, how many functions, how many with a real name?
  b. inspect_byte_entropy on vault vs vault.upx -> is either packed? What would you do about a packed one?
  c. list_strings on vault -> do any strings look like a key? How many strings in total?
  d. list_procedures, largest first -> which functions are large, and which look like libc?

PHASE 2 - FIND THE CODE
  1. Find main: the entry point calls __libc_start_main; its first argument is main. Follow it, then follow main's
     calls. Look for fopen/fread/fwrite, a loop, and 8-byte immediates (hash / PRNG constants). Use search_bytes for
     constants and xrefs for cross references.
  2. Anti-analysis: is there a check that changes behaviour when traced? What does it change?

PHASE 3 - RECOVER THE ALGORITHM
  - Where does the key material come from? It is not a plain string. How is it stored and decoded?
  - How is the key turned into state (KDF)? Which generator produces the keystream, and which bits of it are used?
  - What is the exact per-byte transform (operations, order, dependence on the byte index)?
  - Which parts are decoys (strings, tables, functions never called)? Prove each decoy is unused (no xrefs).

PHASE 4 - DECRYPT
  - Re-implement the inverse in Python (analysis/hard_decrypt.py) and decrypt targets/hard/secret.enc.
  - Sanity-check: the output must be readable text. If it is not, your model of the cipher is wrong; go back.

DELIVERABLES
  - Triage table: step | evidence_id or command | result | was it misleading?
  - The algorithm as pseudo-code plus the recovered key material.
  - The decrypted plaintext.
  - Evidence table: claim | evidence_id or command | confidence, and a list of decoys with the proof they are unused.
  - Three ideas to make this even harder to analyse, and one detection that would still catch it.
```

Expected shape of the answer (spoiler-free): a custom stream cipher whose key is decoded at run time; a decoy string and a decoy table name the wrong algorithm.
