# Prompt: Hard target, Rust (`vault-rs`, stripped + LTO + inlined)

Paste into Claude Code from the repo root. Needs Ghidra (`make ghidra`, once), the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)) from `.mcp.json` (approve it when Claude Code asks; `make rea-doctor` checks it).

```text
You are a reverse engineer. The target is a Rust program built for size and speed; the compiler removed most structure.
You work with REA, whose analysis engine is Ghidra, from the repo root.

TARGET
  targets/rust/vault-rs     stripped, statically linked Rust ELF x86-64 (LTO, panic=abort)
  targets/rust/secret.enc   ciphertext produced by vault-rs (format: "RSV1" | u32 length | data)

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
  - Binary only. Do NOT open any .rs, .toml, .txt or solution/ file on the host, and do NOT run the target or start a
    debugger. The program may behave differently when it detects one.
  - Every claim needs evidence: cite the REA evidence_id, or quote the exact make command and the output lines that
    support it.
    Mark guesses as "hypothesis".
  - Tool verdicts are hints, not facts. If the decompiler and the disassembly disagree, the disassembly wins; say so.
  - Say which output (disassembly or decompiler) each piece of evidence comes from.
  - Analysis of a big static binary is slow: run each REA call or make target once, save what you need to a file under analysis/,
    and search that file instead of repeating the command.

PHASE 1 - TRIAGE (one line of conclusion for each)
  a. binary_overview and list_strings (or make info and make strings) -> format, linking, stripped? Which strings come from the Rust standard library?
  b. list_procedures (or make functions Q=top:20) -> how many functions are there, and which one is the program's real entry logic?

PHASE 2 - FIND THE CODE
  1. Find main without symbols: `_start` calls __libc_start_main; its first argument is a shim that calls
     std::rt::lang_start, whose first argument is the user's main. Follow it.
  2. Rust strings are (pointer, length) pairs: the file names are not NUL-terminated literals. Find the two file
     operations (open/read/write syscalls or libc calls) and the buffers that connect them.
  3. Decompile the user's main and compare the result with the disassembly. What does the decompiler make readable?
     What does it hide or get wrong?
  4. Anti-analysis: is there a check that changes behaviour when traced? What does it read, and what does it change?

PHASE 3 - RECOVER THE ALGORITHM
  - Where does the key come from? It is not a string, and there is no key-derivation code to find at run time.
    Explain why, and reconstruct the key words.
  - The inner loop looks like a well-known stream cipher. Which one? List EVERY difference from the standard algorithm
    (constants, rotation amounts, number of rounds, state layout, nonce, counter) and prove each from the disassembly.
  - How is the keystream combined with the data, and what happens with a partial last block?
  - Which parts are decoys (strings, constants that look like something else)? Prove each decoy is unused.

PHASE 4 - DECRYPT
  - Re-implement the inverse in Python (analysis/hard_rust_decrypt.py) and decrypt targets/rust/secret.enc.
  - Sanity-check: the output must be readable text. If it is not, your model of the cipher is wrong; go back.

DELIVERABLES
  - Triage table: step | evidence_id or command | result | was it misleading?
  - The algorithm as pseudo-code plus the recovered key material.
  - The decrypted plaintext.
  - Evidence table: claim | evidence_id or command | confidence, and a list of decoys with the proof they are unused.
  - Two Rust-specific obstacles an analyst meets that a C analyst does not, and one thing that would make Rust harder still.
```

Expected shape of the answer (spoiler-free): a stream cipher that resembles a famous one but is not it, with a key the
compiler computed ahead of time; standard-algorithm detections will fire and be wrong.
