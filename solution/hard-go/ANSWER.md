# Answer key: sample/hard-go/main.go (spoilers)

The prompt is `prompts/hard-go.md`. The program (`vault-go`) reads `secret.txt`, encrypts it and writes `secret.enc` as
`"GOV1" | u32 little-endian length | ciphertext` (the data is padded with zeros to a multiple of 8). It takes no arguments.
Run `python solution/hard-go/solve.py` to decrypt `sample/hard-go/secret.enc`.

## The answer

- **Key material**: an 18-byte masked array, decoded with `seed[i] = masked[i] ^ (0x5a + 7*i)`, which gives
  `mole-in-the-tunnel`.
- **Key derivation**: SHA-256 of the seed, then SHA-256 again 999 more times (1000 in total). The real `crypto/sha256` is
  used, so its constants are a KDF, not the cipher.
- **Key schedule**: `s = u64le(hash[0:8]) | 1`, then six xorshift64* steps (12/25/27, multiplier `0x2545F4914F6CDD1D`).
  Each round key is the high 32 bits of one output.
- **Cipher**: 64-bit blocks, a 6-round Feistel network. The round function alternates between two implementations behind
  a Go interface (round `i & 1`):
  - `mulMix(x, k) = rotl32(x * 0x9E3779B1 ^ k, 5) + (x >> 3)`
  - `addMix(x, k) = rotl32((x + k) * 0x85EBCA6B, 13) ^ (x << 7)`
- **Whitening**: each block is XORed with `rotl64(index * 0x9E3779B97F4A7C15, 17)` first, so blocks are independent and
  four goroutines encrypt them in parallel.
- **Inverse**: undo the Feistel rounds in reverse order with the same round keys, then remove the whitening.
- **Plaintext**: `The gopher dug three tunnels; the vault key is hidden in the third one.`

## The traps

- **The Go runtime**: thousands of `runtime.*` and library functions around about fifteen of the program's own. The
  binary is stripped (`-s -w`, `-trimpath`), but Go keeps function names in `pclntab`. Ghidra's GolangAnalyzer
  extension restores them (plain Ghidra 12.2 shows no names); start from `main.main` and `main.newCipher`.
- **Strings have no NUL**: Go strings are (pointer, length) pairs, so `strings` prints one long merged blob. Search for
  the text you expect, for example `TracerPid` or `GOV1`.
- **Goroutines and channels**: `main.main` does not call the cipher. It starts worker goroutines (closures inside `main.main`) that read jobs
  from a channel and call `block`.
- **Interface dispatch**: the round function is called through an itab, so the call target is not a plain address.
  Find the two `mix` methods by their constants: `0x9E3779B1` and `0x85EBCA6B`.
- **Decoys**: `ledger v3 | cipher=AES-256-GCM | key=6b65792d...` is never used, and the SHA-256 constants make tools
  shout "SHA-256" when it is only key stretching.
- **Anti-debug**: if `/proc/self/status` has a non-zero `TracerPid`, `seed[0]` is flipped and the output changes silently.

## How a reverse engineer gets there

1. **Triage**: `make info` (Go, static), `make functions Q=main.` (the program's own functions, with GolangAnalyzer).
2. **Key**: in `main.newCipher`, the masked array, the `0x5a + 7*i` decode, `sha256.Sum256` in a loop of 999, then the
   xorshift64* schedule (`make search HEX=1ddd6c4f91f44525` finds its multiplier).
3. **Cipher**: the `block` method: the whitening (`make search HEX=157c4a7fb979379e`, the `0x9E3779B97F4A7C15` constant),
   six rounds, and the two `mix` methods behind the interface.
4. **Write the inverse** and check that the output is readable text.
