/* Decrypt demo data (real ciphertext from sample/easy/secret.enc) and the byte grid it fills. */
import { byId } from './dom.js';

/** sample/easy/secret.enc as hex. */
const CIPHER_HEX =
	'225d1625635b783d4817225921082766111d5d0e147a4e1222475b4f271a0959471849285d1e5965185927590b1e40';
/** The key hard-coded in weakcrypt.exe. */
const KEY = 'S3cr3t!';

/** The ciphertext bytes. */
export const cipher = (CIPHER_HEX.match(/../g) ?? []).map((h) => Number.parseInt(h, 16));

/** The plaintext, one character per byte: plain = (cipher - 7) XOR key. */
export const plain = cipher.map((c, i) =>
	String.fromCharCode(((c - 7) & 0xff) ^ KEY.charCodeAt(i % KEY.length))
);

/** A character as shown in a byte cell (newline and space get visible symbols).
 * @param {string} ch */
export function glyph(ch) {
	if (ch === '\n') {
		return '↵';
	}
	if (ch === ' ') {
		return '␣';
	}
	return ch;
}

byId('bytes').innerHTML = cipher
	.map(
		(c, i) =>
			`<div class="b"><span>${c.toString(16).padStart(2, '0')}</span><small>${i}</small></div>`
	)
	.join('');

/** The element that shows the decrypted text. */
export const plainEl = byId('plain');
plainEl.textContent = plain.join('').trim();
