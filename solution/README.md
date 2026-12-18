# Solutions (spoilers)

Answers for every sample in `sample/`. If you are here to learn, **try each sample yourself first**: you learn reverse
engineering by getting stuck and finding the way out, and reading an answer skips exactly that part.

| Sample | Prompt | Answer |
|---|---|---|
| `sample/easy` (weakcrypt) | `prompts/easy.md` | `easy/ANSWER.md`, `python solution/easy/solve.py` |
| `sample/todo` (todo app + SQLite) | `prompts/easy-todo.md` | `todo/ANSWER.md` |
| `sample/hard` (vault, C) | `prompts/hard.md` | `hard/ANSWER.md`, `python solution/hard/solve.py` |
| `sample/hard-go` (vault-go) | `prompts/hard-go.md` | `hard-go/ANSWER.md`, `python solution/hard-go/solve.py` |
| `sample/hard-rust` (vault-rs) | `prompts/hard-rust.md` | `hard-rust/ANSWER.md`, `python solution/hard-rust/solve.py` |

## How to use them to learn

1. **Start with `easy`, by hand.** Follow the six steps from the talk with `make` (run `make help` to see them): recon, strings, functions,
   disassemble, decompile, key. Only the binaries in `targets/` (`make targets`); don't open the `.c` files, and never run
   a sample you are analyzing.
2. **Stuck? Take a hint, not the answer.** The prompt in `prompts/` lists the steps and the tools for each sample. Read the
   step you are on and try again before you open anything here.
3. **Write down your answer first**, then compare: the key, the formula and the plaintext (for todo: the schema and the
   bugs). Where you differ, go back to the disassembly and find out why; that is where the learning is.
4. **Then let an agent do it.** Paste the prompt into Claude Code with REA and compare its answer and evidence with yours
   and with the answer here. An agent's answer is a hypothesis until the evidence checks out.
5. **Change the sample and repeat.** Edit `sample/easy/weakcrypt.c` (another key, another operation), rebuild it with
   `make sample`, and solve it again without looking.

Each `ANSWER.md` gives the key, the algorithm, the plaintext, the traps in that sample (decoys, anti-debug, packing)
and the path a reverse engineer takes to the answer. The solvers decrypt each sample's `secret.enc` without running the sample, using only what reverse engineering
recovers. Agents are told not to read this folder, and `make test-prompts` blocks it.
