import { quote } from './quoting.js';
import { codePoints, LABEL, QUANTUM, type BytesEncoding } from './rfc4648.js';

/**
 * What was wrong with a text refused as an encoding of octets, with the index each reports:
 *
 * - `LENGTH`: the text's length, in code points, is not a whole number of its encoding's quanta:
 *   4 characters in base64 and base64url, 8 in base32, 2 in base16. It names no index.
 * - `CHARACTER`: a character outside the encoding's alphabet where a character of it belongs: a
 *   space, a line break, a character beyond ASCII, the other base64 alphabet's `+`, `/`, `-` or
 *   `_`, a lower-case letter in base32, and a `=` in base32 before the run of padding that ends
 *   the text, or anywhere in base16. The index is that character.
 * - `PADDING`: padding that cannot end the text. In base64 and base64url, a `=` that begins a
 *   quantum, or follows its first character, or follows its second without a second `=` after
 *   it; the index is that first `=` of the quantum. In base32, a run of padding ending the text
 *   whose length is not 0, 1, 3, 4 or 6; the index is the run's first `=`.
 * - `TRAILING`: a character after the padding that ends a quantum, in base64 and base64url: the
 *   padding must end the text. The index is the first character after it.
 *
 * A text that breaks two rules is refused for the one its encoding judges first: its length in
 * every encoding, then in base32 the run of padding that ends it, then its characters from the
 * left.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type BytesSyntaxReason = 'LENGTH' | 'CHARACTER' | 'PADDING' | 'TRAILING';

/**
 * The option of a parser that refused a number of octets, in the order a parser judges them, each
 * before a character of the text is read:
 *
 * - `MIN_LENGTH`: fewer octets than `minLength`.
 * - `MAX_LENGTH`: more octets than `maxLength`.
 * - `LENGTH`: other than `length` octets.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type BytesConstraint = 'MIN_LENGTH' | 'MAX_LENGTH' | 'LENGTH';

/**
 * Why and where a text is not of its encoding, as data: what a refusal function answers and a
 * {@link BytesSyntaxError} states.
 */
export interface BytesSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: BytesSyntaxReason;
  /**
   * The index, from 0, of the character the {@link reason} names, in the text's UTF-16 units;
   * absent where the reason is `LENGTH`, which names none.
   */
  readonly index?: number;
}

/**
 * The option of a parser that refused a text for the octets it holds, as data: what a
 * {@link BytesConstraintError} states. The text may be of the encoding or not.
 */
export interface BytesConstraintRefusal {
  /** The option that refused the octets. */
  readonly constraint: BytesConstraint;
  /**
   * The number of octets the text holds by its size and its padding: the number a text of the
   * encoding is read to.
   */
  readonly count: number;
}

/**
 * Why a text was refused, as data: `'constraint' in refusal` where an option refused the number of
 * octets it holds, `'reason' in refusal` where the text is of a number admitted and is not of the
 * encoding.
 */
export type BytesRefusal = BytesSyntaxRefusal | BytesConstraintRefusal;

/**
 * Thrown when text is not of the encoding it is read in. {@link reason} and {@link index} say
 * what was wrong and where, and are the same in every port of this library. The message is for
 * reading and may change: it quotes the text as every `ltr8-*` library does,
 * its first 40 code points, escaping each control, format and separator character, a lone
 * surrogate, `"` and `\`, so that no text can break or forge a line of a log.
 */
export class BytesSyntaxError extends SyntaxError {
  override readonly name = 'BytesSyntaxError';

  /** Why the text was refused. */
  readonly reason: BytesSyntaxReason;

  /**
   * The index, from 0, of the character the {@link reason} names, absent where it is `LENGTH`,
   * which names none. It is what `String.prototype.charAt` takes, an index into the text's
   * UTF-16 units: the same number counted in code points unless a character beyond the Basic
   * Multilingual Plane precedes it.
   */
  declare readonly index?: number;

  constructor(
    encoding: BytesEncoding,
    reason: BytesSyntaxReason,
    index: number | undefined,
    text: string,
  ) {
    super(syntaxMessage(encoding, reason, index, text));
    this.reason = reason;
    if (index !== undefined) {
      this.index = index;
    }
  }
}

/**
 * Thrown by a raising read when an option refuses the number of octets the text holds, `maxLength`
 * at its default where none is given: a different class from {@link BytesSyntaxError}, so that text
 * not of the encoding and octets of the wrong number are told apart. {@link constraint} names
 * the option and {@link count} is the number refused; the message is for reading and may change.
 *
 * The text may be of the encoding or not: the count is known from its size and its padding, and none
 * of it was read.
 */
export class BytesConstraintError extends RangeError {
  override readonly name = 'BytesConstraintError';

  /** The option that refused the octets. */
  readonly constraint: BytesConstraint;

  /** The number of octets the text holds by its size and its padding. */
  readonly count: number;

  constructor(constraint: BytesConstraint, count: number, limit: number) {
    super(constraintMessage(constraint, count, limit));
    this.constraint = constraint;
    this.count = count;
  }
}

function syntaxMessage(
  encoding: BytesEncoding,
  reason: BytesSyntaxReason,
  index: number | undefined,
  text: string,
): string {
  const label = LABEL[encoding];
  const quoted = ` in ${quote(text)}`;
  switch (reason) {
    case 'LENGTH':
      return `expected ${label} in a multiple of ${String(QUANTUM[encoding])} characters, found ${String(codePoints(text))}${quoted}`;
    case 'CHARACTER':
      return `expected a ${label} character at index ${String(index)}${quoted}`;
    case 'PADDING':
      return `padding that cannot end ${label} at index ${String(index)}${quoted}`;
    case 'TRAILING':
      return `expected the end of the ${label} after its padding, found more at index ${String(index)}${quoted}`;
  }
}

function constraintMessage(constraint: BytesConstraint, count: number, limit: number): string {
  switch (constraint) {
    case 'MIN_LENGTH':
      return `${String(count)} octets are fewer than minLength ${String(limit)}`;
    case 'MAX_LENGTH':
      return `${String(count)} octets are more than maxLength ${String(limit)}`;
    case 'LENGTH':
      return `${String(count)} octets are not length ${String(limit)}`;
  }
}
