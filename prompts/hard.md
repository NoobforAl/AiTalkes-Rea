# Prompt: Hard target (`vault`, stripped + static + obfuscated)

Paste into Claude Code from the repo root. Needs Ghidra (`make ghidra`, once), the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)) from `.mcp.json` (approve it when Claude Code asks; `make rea-doctor` checks it).

```text
You are a reverse engineer. The target is intentionally hard to analyse. You work with REA, whose analysis
engine is Ghidra, from the repo root.

TARGET
  targets/hard/vault        stripped, statically linked ELF x86-64
  targets/hard/vault.upx    the same program packed with UPX
  targets/hard/secret.enc   ciphertext produced by vault (format: "VLT1" | u32 length | data)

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
  - Binary only. Do NOT open any .c, .txt or solution/ file on the host, and do NOT run the target or start a debugger.
    The program may behave differently when it detects one. Static analysis only.
  - Every claim needs evidence: cite the REA evidence_id, or quote the exact make command and the output lines that
    support it.
    Mark guesses as "hypothesis".
  - Tool verdicts are hints, not facts. If the decompiler and the disassembly disagree, the disassembly wins; say so.
  - Analysis of a big static binary is slow: run each REA call or make target once, save what you need to a file under analysis/,
    and search that file instead of repeating the command.

PHASE 1 - TRIAGE (one line of conclusion for each)
  a. binary_overview (or make info) on vault               -> format, linking, how many functions, how many with a real name?
  b. make entropy on vault vs vault.upx -> is either packed? What would you do about a packed one?
  c. list_strings (or make strings) on vault            -> do any strings look like a key? How many strings in total?
  d. list_procedures (or make functions Q=top:20), largest first -> which functions are large, and which look like libc?

PHASE 2 - FIND THE CODE
  1. Find main: the entry point calls __libc_start_main; its first argument is main. Follow it, then follow main's
     calls. Look for fopen/fread/fwrite, a loop, and 8-byte immediates (hash / PRNG constants). Use search_bytes (make search) for
     constants and xrefs (make xrefs) for cross references.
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
