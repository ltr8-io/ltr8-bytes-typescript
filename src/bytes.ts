import { checkedEncoding, checkedOctets, isEncoding } from './checks.js';
import type { BytesRefusal } from './errors.js';
import { bytesParser, type BytesParser } from './parser.js';
import { write, type BytesEncoding } from './rfc4648.js';

/** The parser of each encoding with no option set, which the plain functions read by. */
const PLAIN: Readonly<Record<BytesEncoding, BytesParser>> = Object.freeze({
  BASE64: bytesParser('BASE64'),
  BASE64URL: bytesParser('BASE64URL'),
  BASE32: bytesParser('BASE32'),
  BASE16: bytesParser('BASE16'),
});

/**
 * Reads the octets `text` spells in `encoding`: the whole text, with its padding where the
 * encoding has padding, and nothing before, within or after it that is not of the alphabet.
 *
 * It reads at most 16 MiB, 16,777,216 octets: {@link bytesParser} makes a parser of another bound.
 *
 * @returns the octets, in a new array over a buffer of its own, which the caller may change
 * @throws BytesConstraintError if the text is of more octets, for `MAX_LENGTH`
 * @throws BytesSyntaxError if the text is not of the encoding, naming why and where
 * @throws TypeError if `text` is not a string or `encoding` is not one of the four
 */
export function parseBytes(text: string, encoding: BytesEncoding): Uint8Array<ArrayBuffer> {
  return PLAIN[checkedEncoding(encoding)].parse(text);
}

/**
 * The octets `text` spells in `encoding`, in a new array as {@link parseBytes} returns them, or
 * `undefined` where it would not return octets. It never throws: a `text` that is not a string
 * and an `encoding` that is not one of the four are answered `undefined` too.
 */
export function tryParseBytes(
  text: string,
  encoding: BytesEncoding,
): Uint8Array<ArrayBuffer> | undefined {
  return isEncoding(encoding) ? PLAIN[encoding].tryParse(text) : undefined;
}

/**
 * Whether {@link parseBytes} would return octets. No array is made, and it never throws: a `text`
 * that is not a string and an `encoding` that is not one of the four are answered `false`.
 */
export function isValidBytes(text: string, encoding: BytesEncoding): boolean {
  return isEncoding(encoding) && PLAIN[encoding].isValid(text);
}

/**
 * Why and where {@link parseBytes} would refuse `text`, as data and without an error made, or
 * `undefined` where it would return octets. No array is made. The answer is frozen, and is what
 * the error of {@link parseBytes} states: the reason of a `BytesSyntaxError`, with its index or
 * none, or the constraint, `MAX_LENGTH`, the count and the bound of a `BytesConstraintError`.
 *
 * @throws TypeError if `text` is not a string or `encoding` is not one of the four
 */
export function bytesRefusal(text: string, encoding: BytesEncoding): BytesRefusal | undefined {
  return PLAIN[checkedEncoding(encoding)].refusal(text);
}

/**
 * Writes `octets` in `encoding`: padded where the encoding has padding, base32 in upper case and
 * base16 in lower case. {@link parseBytes} reads the text back to the same octets. Writing has no
 * bound of its own, so a text of more than 16 MiB takes a parser made to read as many.
 *
 * The array is read and not kept, and a view of a larger buffer is read from where the view
 * starts to where it ends.
 *
 * @throws TypeError if `octets` is not a `Uint8Array` or `encoding` is not one of the four
 */
export function bytesText(octets: Uint8Array, encoding: BytesEncoding): string {
  return write(checkedEncoding(encoding), checkedOctets(octets));
}
