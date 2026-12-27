/**
 * The base encodings of RFC 4648: base64, base64url, base32 and base16, each read from text to
 * octets and written back, by a format of one encoding and its options.
 *
 * The value is the octets, the host's `Uint8Array`, and no type is defined for it. Every array
 * returned is new and the caller's, and every array given is read and not kept, so neither side
 * changes the other's later.
 *
 * The text is the RFC's alphabet, padded, and nothing else: no space, no line break, no
 * character of another alphabet, and no text whose padding is left off unless a format of base64
 * or base64url allows it. Base32 is read in upper case only; base16 is read in either case and
 * written in lower case. The bits of a final character beyond the last whole octet are ignored,
 * which the RFC lets a reader do.
 *
 * This is the whole surface, an explicit list.
 */

// The four encodings.
export { BYTES_ENCODINGS, type BytesEncoding } from './rfc4648.js';

// A format: the reads and the writes of one encoding under its options, and its refusals.
export {
  BYTES_READ_REFUSAL,
  BYTES_WRITE_REFUSAL,
  bytesFormat,
  bytesOptionViolations,
  STANDARD_BYTES_FORMAT,
  type BytesFormat,
  type BytesFormatOptions,
  type BytesOptionName,
  type BytesOptionRule,
  type BytesOptionViolation,
  type BytesReadRefusal,
  type BytesValue,
  type BytesWriteRefusal,
  type ResolvedBytesFormatOptions,
} from './format.js';

// Why a text, or a number of octets, was refused.
export {
  BytesConstraintError,
  BytesSyntaxError,
  isBytesParserError,
  type BytesConstraint,
  type BytesParserError,
  type BytesSyntaxReason,
} from './errors.js';
