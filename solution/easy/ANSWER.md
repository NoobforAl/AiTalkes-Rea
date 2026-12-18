# Answer key: sample/easy/weakcrypt.c (spoilers)

The prompt is `prompts/easy.md`. The program reads `secret.txt`, scrambles it and writes `secret.enc`. It takes no
arguments. Run `python solution/easy/solve.py` to decrypt `sample/easy/secret.enc`.

## The answer

- **Key**: `S3cr3t!`, 7 bytes, a constant at `0x140003000`.
- **Encryption** (in `FUN_140001130`, the source's `weak_encrypt`): `c[i] = (p[i] ^ key[i % 7]) + 7` (mod 256)
- **Decryption**: `p[i] = ((c[i] - 7) mod 256) ^ key[i % 7]`
- **Plaintext**: `This is the key, AI can decompile everything`
- **Why it is weak**: the key is short, repeats and sits in the binary in plain text, and XOR and +7 are both
  reversible. A known plaintext gives you the key, too: `key[i % 7] = ((c[i] - 7) mod 256) ^ p[i]`.

## How a reverse engineer gets there (the six steps on the slides)

1. **Recon**: `make info T=targets/easy/weakcrypt.exe`: a 64-bit PE built with clang, 69 functions (28 with a real name).
2. **Strings**: `make strings T=targets/easy/weakcrypt.exe Q=s3cr3t,secret,encrypted` shows `"S3cr3t!"` at
   `0x140003000` next to the file names `secret.txt` / `secret.enc`. It looks like a key.
3. **Functions**: `make xrefs T=targets/easy/weakcrypt.exe A=0x140003000` shows that only `FUN_140001130` reads the key, and
   `main` (`FUN_140001000`) calls it between `fread` and `fwrite`.
4. **Disassemble**: `make disasm T=targets/easy/weakcrypt.exe F=FUN_140001130`. The loop body is
   `DIV` by `[RSP+0x10]` (= 7, so `i % 7`), `LEA RCX,[0x140003000]` (the key), `XOR EAX,ECX`, `ADD EAX,0x7`.
   The compiler replaced `strlen(KEY)` with the constant 7.
5. **Decompile**: `make decompile T=targets/easy/weakcrypt.exe F=FUN_140001130` gives the same thing in one line (its loop counter
   `local_20` renamed to `i` here): `*(byte *)(param_1 + i) = (*(byte *)(param_1 + i) ^ "S3cr3t!"[i % 7]) + 7;`
6. **Key and plaintext**: invert the formula (subtract 7, then XOR) and run it over `secret.enc`.
