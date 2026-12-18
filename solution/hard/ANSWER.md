# Answer key: sample/hard/vault.c (spoilers)

The prompt is `prompts/hard.md`. The program reads `secret.txt`, encrypts it and writes `secret.enc` as
`"VLT1" | u32 little-endian length | ciphertext`. It takes no arguments. Run `python solution/hard/solve.py` to decrypt
`sample/hard/secret.enc`.

## The answer

- **Key material**: a 12-byte blob `ENC_SEED` (`f3 c8 d3 8b 98 d8 82 e9 dc 9b 8c d4`), never a plain string. Decoded at
  run time with `seed[i] = ENC_SEED[i] ^ (0xA5 ^ i)`, which gives `Vlt-9x!Kq7#z`.
- **Key derivation**: `state = FNV-1a-64(seed) | 1` (offset `0xcbf29ce484222325`, prime `0x100000001b3`).
- **Keystream**: xorshift64* (shifts 12/25/27, multiplier `0x2545F4914F6CDD1D`); each byte uses the top 8 bits of one output.
- **Per byte**: `c[i] = rotl8(p[i] ^ ks[i], i & 7) + (i * 31)` (mod 256)
- **Inverse**: `p[i] = rotr8((c[i] - i * 31) mod 256, i & 7) ^ ks[i]`
- **Plaintext**:

  ```text
  Top secret: the vault key lives in a decoded blob.
  FLAG{r3v3rs3_th3_k3y_str34m_2026}
  ```

## The traps

- **Stripped and static**: 734 functions and none has a name; almost all of them are libc. Ghidra 12.2 also misses `main`
  (`0x401930`). Find it from the entry point: the first argument passed to `__libc_start_main` is `main`.
- **State machine**: `main` does not call the stages directly. A table of three function pointers (guard, derive, crypt)
  runs in a loop, and each stage returns the number of the next one.
- **Decoys**: the string `vault v2 | cipher=AES-256-CBC | key=6b65792d6465636f792d3031` and a real AES S-box are in the
  binary but nothing reads them (`make xrefs` finds no code references). The cipher is not AES.
- **Anti-debug**: `ptrace(PTRACE_TRACEME)` fails under a debugger, and then `seed[0]` is flipped. A debugged run writes
  a different ciphertext, so dynamic analysis gives a wrong key without any error.
- **UPX**: `vault.upx` is the same program packed. Entropy goes from 6.21 to 7.92 bits/byte, and the packed file has
  almost no readable code. `upx -d` unpacks it; or analyze `vault`, which is the same code.

## How a reverse engineer gets there

1. **Triage**: `make info`, `make entropy` on both files, `make strings` (the AES string is the first thing you see, and
   it is a lie), `make functions Q=top:20` (the big ones are libc).
2. **Find main**: from the entry point to `__libc_start_main`'s first argument, then `fopen` / `fread` / `fwrite`.
3. **Find the crypto by its constants**: `make search T=targets/hard/vault HEX=1ddd6c4f91f44525` (the xorshift64*
   multiplier, little-endian) and `HEX=25232284e49cf2cb` (the FNV-1a offset) each occur once in the
   binary, as immediates inside the instructions of the code that uses them.
4. **Find the key**: the FNV-1a code hashes a 12-byte buffer that a loop has just decoded; follow that loop back to its
   source, the blob (`make search HEX=f3c8d38b98d882e9`), and read the decode (`^ (0xA5 ^ i)`).
5. **Write the inverse** and check that the output is readable text. If it is not, a detail (the rotate amount, the
   top byte, the `| 1`) is wrong.
