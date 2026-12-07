# Prompt: Easy target #2, a todo app with SQLite (`todo.exe`)

Paste into Claude Code from the repo root. Needs Ghidra (`make ghidra`, once), the staged targets (`make targets`) and the REA MCP server ([github.com/morluto/rea](https://github.com/morluto/rea)) from `.mcp.json` (approve it when Claude Code asks; `make rea-doctor` checks it).

```text
You are a reverse engineer. You work with REA, whose analysis engine is Ghidra, from the repo root.

TARGET
  targets/todo/todo.exe     (PE32+ x86-64, a small command-line todo list that stores its data in a SQLite database)
  The program is a black box: you have no source. Your job is to recover its database schema and find its bugs.

TOOLS - REA first
  The MCP server `rea` (REA, with Ghidra as its analysis engine) is your primary tool. Every REA result is Evidence
  with an evidence_id. Workflow:
    1. open_binary   path = the ABSOLUTE path of the target (REA rejects relative paths; resolve it from the repo
                     root), provider_id = "ghidra". The first open analyzes the file.
    2. Look around:  binary_overview, list_strings / search_strings, list_procedures / search_procedures,
                     procedure_info, procedure_assembly, procedure_pseudo_code (Ghidra's decompiler), procedure_callers /
                     procedure_callees / procedure_references, xrefs, read_bytes.
    3. close_binary when you are done.
  Ghidra names unnamed functions FUN_<address>. Imported functions (sqlite3_*, strcpy, ...) keep their names.
  Python is available for your own scripts.

CROSS-CHECK - the same Ghidra through make (run from the repo root; use it to confirm what REA tells you, or if REA is
unavailable; every target takes T=<binary>)
  make info T=<binary>                         format, architecture, sections, entry point
  make strings T=<binary> Q=a,b,c              defined strings, optionally filtered
  make functions T=<binary> Q=a,b,c            function list, filtered by name or address (Q=top:20: the 20 largest)
  make disasm T=<binary> F=<name or 0xADDR>    disassembly of one function
  make decompile T=<binary> F=<name or 0xADDR> Ghidra decompiler output (C)
  make xrefs T=<binary> A=<name or 0xADDR>     what references an address or function

RULES
  - Binary only. Do NOT open any .c, .txt, .md or solution/ file under sample/ or solution/, and do NOT run the target.
  - Every claim needs evidence: cite the REA evidence_id, or quote the exact make command and the output lines that
    support it.
  - If something is only a guess, label it "hypothesis" and say what would confirm it.

STEPS (report each one briefly)
  1. Recon: format, architecture, imports. Which library does it use for storage? (binary_overview, or make info)
  2. Strings: which strings are SQL? Which are command names, file names, error messages?
  3. Structure: find main (the function that calls sqlite3_open). How does it choose a command? List the commands and the
     function behind each one (use xrefs from the SQL strings back to their functions).
  4. Schema: reconstruct every table, column, type, default, key, foreign key and index the program creates.
  5. Bugs: decompile each command function and look for memory-safety and SQL problems. For each bug give: the function,
     the vulnerable line in decompiled form, why it is a bug, an input that triggers it, and a fix.
  6. Write the schema as a .sql file you save as analysis/todo_schema.sql.

DELIVERABLES
  - The complete database schema (CREATE statements).
  - The command-line interface: every command and the SQL it runs.
  - A list of bugs, most severe first, with the evidence for each.
  - A table: claim | evidence_id or command | confidence.
  - One paragraph: what would you change so that this class of bug cannot happen again?
```

Expected shape of the answer (spoiler-free): two tables and an index in one SQL string, and at least two distinct bug classes in the code that handles the command-line input.
