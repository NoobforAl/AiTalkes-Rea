"""SPOILER - answer key for sample/easy (weakcrypt). Decrypts secret.enc without running weakcrypt.
Recovered by reverse engineering FUN_140001130 (weak_encrypt): key "S3cr3t!" at 0x140003000 (7 bytes),
per byte: c = (p ^ key[i % 7]) + 7 mod 256, so p = ((c - 7) mod 256) ^ key[i % 7].
"""
import os, sys

KEY = b"S3cr3t!"

def decrypt(blob):
    return bytes(((c - 7) & 0xFF) ^ KEY[i % len(KEY)] for i, c in enumerate(blob))

if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "sample", "easy", "secret.enc")
    print(decrypt(open(path, "rb").read()).decode())
