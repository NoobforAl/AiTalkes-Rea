# Answer key: sample/hard-rust/src/main.rs (spoilers)

The prompt is `prompts/hard-rust.md`. The program (`vault-rs`) reads `secret.txt`, encrypts it and writes `secret.enc` as
`"RSV1" | u32 little-endian length | ciphertext` (same length as the plaintext). It takes no arguments. Run
`python solution/hard-rust/solve.py` to decrypt `sample/hard-rust/secret.enc`.

## The answer

- **Key**: eight 32-bit words, computed by the compiler (`const fn`), so they only exist as folded constants:
  `f918eb6b 652c43fc 5ed4cab6 7e501f98 8659f993 6f3a73f6 17e2e936 8a6a92ef`.
  They come from a xorshift32 (13/17/5) seeded with `0x9E3779B9 ^ 0xC0FFEE11`;
  word `i = rotl32(s * 0x2545F491, 7) ^ (i * 0x01000193)`.
- **Cipher**: a stream cipher shaped like ChaCha, but not ChaCha:
  - constants (sigma) are the Murmur3 numbers `0x1b873593 0xcc9e2d51 0x85ebca6b 0xc2b2ae35`, not `"expand 32-byte k"`;
  - the quarter round rotates by 11, 9, 13, 5 (ChaCha uses 16, 12, 8, 7);
  - 8 rounds (4 column + diagonal double rounds).
- **State**: `sigma[4] | key[8] | counter | nonce[3]`, with `nonce = (plaintext length, 0xA5A5A5A5, 0x5A5A5A5A)` and the
  counter = the 64-byte block number.
- **Keystream**: the state after the rounds plus the initial state, as little-endian bytes, XORed with the data. XOR is
  its own inverse, so decrypting is the same operation.
- **Plaintext**: `Ownership moved, but the secret was borrowed twice. Ask the borrow checker.`

## The traps

- **LTO, `panic=abort`, stripped**: no symbols and no tidy `encrypt` function; the cipher is inlined into one big `main`
  together with the file I/O, and the `chunks_mut` / `zip` iterator loops are fused.
- **The key is not data you can find by name**: it was computed at compile time. Its words appear as immediate
  constants in the code (`make search HEX=6beb18f9` finds the first word).
- **Detection rules lie**: the Murmur3 constants make tools say "MurmurHash", and the quarter-round shape says "ChaCha".
  Both are wrong; read the rotation amounts and the constants yourself.
- **Decoy**: `cipherbox 2 | ChaCha20-Poly1305 | key=6b65792d...` is printed only when the program gets 9 or more
  arguments, and never used as a key.
- **Anti-debug**: if `/proc/self/status` has a non-zero `TracerPid`, `key[0]` is flipped and the output changes silently.
- **Strings are (pointer, length)**: file names like `secret.txt` are not NUL-terminated, so `strings` may merge them
  with their neighbours.

## How a reverse engineer gets there

1. **Triage**: `make info` (Rust, stripped), `make strings Q=secret,RSV1,TracerPid` to find `main` through the file
   names and the format tag.
2. **Find the rounds**: `make search HEX=9335871b` (the first sigma word) leads to the state setup; the quarter round shows
   up as add / xor / rotate with 11, 9, 13 and 5.
3. **Find the key**: the eight 32-bit key words copied into the state right after sigma (search for each, as above), and the nonce built from the
   length, `0xA5A5A5A5` and `0x5A5A5A5A`.
4. **Write the keystream generator**, XOR it with the ciphertext and check that the output is readable text.
