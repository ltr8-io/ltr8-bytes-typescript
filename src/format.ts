import { codePointLength } from '@ltr8/unicode-units';
import { checkedEncoding, checkedOctets, checkedText, isText, octetsOf } from './checks.js';
import {
  BytesConstraintError,
  BytesSyntaxError,
  type BytesConstraint,
  type BytesSyntaxReason,
} from './errors.js';
import { count, octetsOfSize, scan, write, type BytesEncoding, type Refusal } from './rfc4648.js';

/** The `maxLength` of a format that is given neither it nor `length`: 16 MiB. */
const USUAL_LENGTH = 16_777_216;

/** The most octets an option may state, and the `maxLength` beside a `length`: 128 MiB. */
const MOST_LENGTH = 134_217_728;

/**
 * The options of a format, each unset where it is left out. `bytesFormat` copies them, and keeps
 * nothing of the object given.
 *
 * The three lengths count octets, never characters: four characters are three octets in base64
 * and two in base16. A text is judged by the number its size in code points and its padding give,
 * before any of it is read, and octets written by their number, before any is written. Each is an
 * integer of 0 to 134,217,728, which is 128 MiB; that and the default of `maxLength` are the
 * library's own bounds and no standard's.
 */
export interface BytesFormatOptions {
  /** The encoding the format reads and writes: `'BASE64'` where it is not set. */
  readonly encoding?: BytesEncoding;
  /** The exact number of octets admitted. It changes neither `minLength` nor `maxLength`. */
  readonly length?: number;
  /** The fewest octets admitted: 0 where it is not set. */
  readonly minLength?: number;
  /**
   * The most octets admitted: 16,777,216, which is 16 MiB, where neither it nor `length` is set,
   * and 134,217,728 where `length` is set and it is not.
   */
  readonly maxLength?: number;
  /**
   * Whether the last quantum of a base64 or base64url text may be short of its padding, as RFC
   * 9651's Byte Sequence and RFC 7515's base64url write it: off, RFC 4648's reading, where it is
   * not set. Set, `TQ` and `TQ=` read as `TQ==` does, and `TWE` as `TWE=`; a text of 4n + 1
   * characters that does not end in `=` is still refused for `LENGTH`, more `=` than complete the
   * quantum for `TRAILING`, and every other text as without it. A write pads always. Only base64
   * and base64url take it: set for base32 or base16, it makes no format.
   */
  readonly allowMissingPadding?: boolean;
  /** What a read throws in place of octets it refuses: {@link BYTES_READ_REFUSAL} where unset. */
  readonly readRefusal?: BytesReadRefusal;
  /** What a write throws in place of a text it refuses: {@link BYTES_WRITE_REFUSAL} where unset. */
  readonly writeRefusal?: BytesWriteRefusal;
}

/**
 * The options as a format holds them, frozen: each in force, its default where it was not given,
 * and `length` only where it was given, since no exact number is held to otherwise. The two
 * refusals are not among them. A format made of them reads, writes and refuses the same texts as
 * the first, with the library's own refusals; made of them and the same refusals, it throws the
 * same errors too.
 */
export interface ResolvedBytesFormatOptions {
  readonly encoding: BytesEncoding;
  readonly length?: number;
  /** The fewest octets admitted: what was given, else 0. */
  readonly minLength: number;
  /**
   * The most octets admitted: what was given, else 16,777,216, or 134,217,728 where `length` is
   * given. A `length` changes neither bound, so a caller who wants the tightest reads it first.
   */
  readonly maxLength: number;
  readonly allowMissingPadding: boolean;
}

/** The name of an option a {@link BytesOptionViolation} may be about. */
export type BytesOptionName = Exclude<keyof BytesFormatOptions, 'readRefusal' | 'writeRefusal'>;

/**
 * What is wrong with options that make no format, as {@link bytesOptionViolations} reports it:
 *
 * - `OUT_OF_RANGE`: {@link BytesOptionViolation.option} is negative, or above 128 MiB.
 * - `CONFLICT`: the option and {@link BytesOptionViolation.other} admit nothing between them:
 *   `minLength` above `maxLength`, set or by default, or `length` below `minLength` or above
 *   `maxLength`, which admit no number of octets; or `allowMissingPadding` set for an
 *   `encoding` that is neither base64 nor base64url.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type BytesOptionRule = 'OUT_OF_RANGE' | 'CONFLICT';

/** One reason options make no format, as frozen plain data. */
export interface BytesOptionViolation {
  /** What is wrong. */
  readonly rule: BytesOptionRule;
  /** The option at fault, named as the options object spells it. */
  readonly option: BytesOptionName;
  /** For `CONFLICT`: the option it admits nothing with. Absent otherwise. */
  readonly other?: BytesOptionName;
  /** The index of a list entry at fault: never present, no option being a list. */
  readonly index?: number;
  /** The violation in words, for reading: it may change. */
  readonly message: string;
}

/**
 * What a format's read throws in place of the octets of a text it refuses: each method answers the
 * error to throw, and the read throws it. It is called only where a read refuses, never by a quiet
 * read or a check. Each method is handed what the read was given, the very text and the range, the
 * format that refused, then why. The text must not be kept past the call.
 *
 * Every format has a bound on the number of octets, whatever its options, so a refusal answers
 * both methods; one that refuses one kind its own way spreads {@link BYTES_READ_REFUSAL} for the
 * other.
 */
export interface BytesReadRefusal {
  /**
   * The error for the text over `[from, to)` of `text`, which is not of `format`'s encoding.
   *
   * @param index where, into `text` from its start and not from `from`, in UTF-16 units;
   *   `undefined` for `LENGTH`, which names no position
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: BytesFormat,
    reason: BytesSyntaxReason,
    index: number | undefined,
  ): Error;

  /**
   * The error for the text over `[from, to)` of `text`, whose size says it holds `count` octets,
   * which break `constraint`, the bound of `format` whose figure is `bound`: the first in judging
   * order they break. It is judged before the form, so the text may be none of the encoding.
   */
  length(
    text: string,
    from: number,
    to: number,
    format: BytesFormat,
    constraint: BytesConstraint,
    count: number,
    bound: number,
  ): Error;
}

/**
 * What a format's write throws in place of a text it refuses: each method answers the error to
 * throw, and the write throws it. It is called only where a write refuses, never by a check, and
 * the write then answers nothing.
 *
 * `syntax` is reached by {@link BytesFormat.writeString} alone, and is handed the caller's own text.
 * `length` is reached by every write, and is handed the format, the bound broken and the figures,
 * and nothing of what was to be written: octets and their text may be 128 MiB, and the caller
 * holds them at its call. A write of octets is refused for nothing else, since every octet has a
 * text.
 */
export interface BytesWriteRefusal {
  /**
   * The error for `text`, given to `writeString`, which the format's read refuses as not of
   * `format`'s encoding, for `reason` at `index`, into `text` from its start.
   */
  syntax(
    text: string,
    format: BytesFormat,
    reason: BytesSyntaxReason,
    index: number | undefined,
  ): Error;

  /**
   * The error for a write of `count` octets, which break `constraint`, the bound of `format` whose
   * figure is `bound`. Of `writeString`, the count is the octets the text's code points say it
   * holds.
   */
  length(format: BytesFormat, constraint: BytesConstraint, count: number, bound: number): Error;
}

/**
 * What a read's value function makes of the octets a read admits: handed a new array of exactly
 * the octets, from 0 to its length, which is the caller's to keep, after the options and the text
 * are judged and never for a text refused. {@link BytesFormat.writeParts} takes the same three, so
 * a caller's own type goes both ways.
 */
export type BytesValue<T> = (octets: Uint8Array<ArrayBuffer>, from: number, to: number) => T;

/**
 * Reads octets from text in one encoding and writes them back, under one set of options: made by
 * {@link bytesFormat}. It is frozen, holds no state of a read, and each function of it may be
 * called apart from it, which is how a caller binds one read or one write.
 *
 * A read takes a whole text, or a range `[from, to)` of one in UTF-16 units, and every index it
 * names is into the text as given, counted from its start. The number of octets is judged first,
 * in the order `MIN_LENGTH`, `MAX_LENGTH`, `LENGTH`: it is known from the text's size and its
 * padding, so a text holding the wrong number is refused for that, whatever else is wrong with
 * it, before a character of it is read. A range that is not one, `from` above `to` or `to` past
 * the end, or either not an integer, is a `RangeError` and no refusal of the text.
 *
 * A write answers the text that the format's read gives back as the same octets: padded where the
 * encoding has padding, under `allowMissingPadding` too, base32 in upper case, base16 in lower
 * case, and the bits after the last octet zero. It refuses where that read would refuse the text,
 * so octets whose number an option refuses, the 16 MiB default among them.
 */
export interface BytesFormat {
  /** The options as the format holds them, every one but the two refusals. */
  readonly options: ResolvedBytesFormatOptions;

  /**
   * The octets the text over `[from, to)` spells, if the options admit their number.
   *
   * @returns the octets, in a new array over a buffer of its own, which the caller may change
   * @throws what the format's read refusal answers, by default a `BytesConstraintError` where an
   *   option refuses the number of octets and a `BytesSyntaxError` where the text is not of the
   *   encoding
   * @throws TypeError if `text` is not a string
   * @throws RangeError if the range is not one of `text`
   */
  readonly read: (text: string, from?: number, to?: number) => Uint8Array<ArrayBuffer>;

  /**
   * The octets {@link read} would answer, or `undefined` where it would refuse the text: no
   * refusal is called and no error made. A `text` that is not a string is answered `undefined`.
   *
   * @throws RangeError if the range is not one of `text`
   */
  readonly tryRead: (
    text: string,
    from?: number,
    to?: number,
  ) => Uint8Array<ArrayBuffer> | undefined;

  /**
   * What `value` makes of the octets the text over `[from, to)` spells, read as {@link read} reads
   * them. It is called once, after the text is judged, and never for a text refused.
   *
   * @throws what the format's read refusal answers, where the text is refused
   * @throws TypeError if `text` is not a string, `value` is not a function, or `value` answers
   *   `null` or `undefined`
   * @throws RangeError if the range is not one of `text`
   */
  readonly readValue: <T>(text: string, value: BytesValue<T>, from?: number, to?: number) => T;

  /**
   * What {@link readValue} would answer, or `undefined` where it would refuse the text. The
   * refusal is not called.
   *
   * @throws TypeError if `value` is not a function, or answers `null` or `undefined`
   * @throws RangeError if the range is not one of `text`
   */
  readonly tryReadValue: <T>(
    text: string,
    value: BytesValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;

  /**
   * The text over `[from, to)`, as given, where {@link read} would read it: judged by every option
   * and refused as that read refuses it. No octet is decoded into an array.
   *
   * @throws what the format's read refusal answers, where the text is refused
   * @throws TypeError if `text` is not a string
   * @throws RangeError if the range is not one of `text`
   */
  readonly readString: (text: string, from?: number, to?: number) => string;

  /**
   * What {@link readString} would answer, or `undefined` where it would refuse the text. A `text`
   * that is not a string is answered `undefined`.
   *
   * @throws RangeError if the range is not one of `text`
   */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;

  /**
   * Whether {@link read} would answer octets: no refusal is called, and no array or error is
   * made. A `text` that is not a string is answered `false`.
   *
   * @throws RangeError if the range is not one of `text`
   */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;

  /**
   * The text of `octets`, which {@link read} reads back to the same octets. The array is read and
   * not kept, and a view of a larger buffer is read from where the view starts to where it ends.
   *
   * @throws what the format's write refusal answers, by its `length`, where an option refuses the
   *   number of octets
   * @throws TypeError if `octets` is not a `Uint8Array`
   */
  readonly write: (octets: Uint8Array) => string;

  /**
   * The text of the octets over `[from, to)` of `octets`, the three a value function is handed:
   * as {@link write} writes `octets.subarray(from, to)`.
   *
   * @throws what the format's write refusal answers, by its `length`, where an option refuses the
   *   number of octets
   * @throws TypeError if `octets` is not a `Uint8Array`
   * @throws RangeError if the range is not one of `octets`
   */
  readonly writeParts: (octets: Uint8Array, from: number, to: number) => string;

  /**
   * `text`, as given, where {@link readString} reads it.
   *
   * @throws what the format's write refusal answers where the read would refuse the text: its
   *   `syntax`, handed `text`, the reason and the index, or its `length`, handed the bound and
   *   the figures and nothing of the text
   * @throws TypeError if `text` is not a string
   */
  readonly writeString: (text: string) => string;

  /**
   * Whether {@link write} would answer a text for `octets`: true exactly where every option
   * admits their number, and `false` for what is no `Uint8Array`, where `write` throws `TypeError`.
   * It never throws, calls no refusal, and makes no text or error.
   */
  readonly isWritable: (octets: Uint8Array) => boolean;

  /**
   * Whether {@link writeParts} would answer a text for the octets over `[from, to)` of `octets`,
   * and `false` for what is no `Uint8Array`. A range that is not one is the caller's fault, as in
   * every read.
   *
   * @throws RangeError if the range is not one of `octets`
   */
  readonly isWritableParts: (octets: Uint8Array, from: number, to: number) => boolean;

  /**
   * Whether {@link writeString} would answer `text`: as {@link isValid} answers, since a text is
   * written exactly where it is read, and `false` for what is no string.
   */
  readonly isWritableString: (text: string) => boolean;
}

/**
 * The refusals of a read where a format is given none: a `BytesSyntaxError` or a
 * `BytesConstraintError`, with what its method is handed and nothing of the text. Frozen.
 */
export const BYTES_READ_REFUSAL: BytesReadRefusal = Object.freeze({
  syntax(
    text: string,
    from: number,
    to: number,
    format: BytesFormat,
    reason: BytesSyntaxReason,
    index: number | undefined,
  ): Error {
    return new BytesSyntaxError(format.options.encoding, reason, index, text.slice(from, to));
  },
  length(
    _text: string,
    _from: number,
    _to: number,
    _format: BytesFormat,
    constraint: BytesConstraint,
    count: number,
    bound: number,
  ): Error {
    return new BytesConstraintError(constraint, count, bound);
  },
});

/**
 * The refusals of a write where a format is given none: a `BytesSyntaxError` or a
 * `BytesConstraintError`, holding nothing of the text or the octets. Frozen.
 */
export const BYTES_WRITE_REFUSAL: BytesWriteRefusal = Object.freeze({
  syntax(
    text: string,
    format: BytesFormat,
    reason: BytesSyntaxReason,
    index: number | undefined,
  ): Error {
    return new BytesSyntaxError(format.options.encoding, reason, index, text);
  },
  length(_format: BytesFormat, constraint: BytesConstraint, count: number, bound: number): Error {
    return new BytesConstraintError(constraint, count, bound);
  },
});

const LENGTHS = Object.freeze(['minLength', 'maxLength', 'length'] as const);

/** The options given, each checked to be of its type, in a frozen object of their own. */
interface Given {
  readonly encoding: BytesEncoding;
  readonly length?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly allowMissingPadding: boolean;
  readonly readRefusal: BytesReadRefusal;
  readonly writeRefusal: BytesWriteRefusal;
}

/**
 * Every reason `options` make no format, in the order they are judged: `allowMissingPadding` set
 * for base32 or base16, `minLength` out of its range, `maxLength` out of its range, `minLength`
 * above `maxLength`, `length` out of its range, `length` below `minLength`, `length` above
 * `maxLength`. Empty where {@link bytesFormat} makes a format of them. The refusals are checked
 * for their type alone.
 *
 * @returns a new array of frozen violations, which the caller may change
 * @throws TypeError if `options` is not an object, or an option is set and is not of its type: a
 *   length that is not an integer, an encoding that is not one of the four, an
 *   `allowMissingPadding` that is not a boolean, or a refusal that is not an object of functions
 */
export function bytesOptionViolations(options: BytesFormatOptions = {}): BytesOptionViolation[] {
  return violations(given(options));
}

function violations(set: Given): BytesOptionViolation[] {
  const { encoding, length, minLength, maxLength, allowMissingPadding } = set;
  const found: BytesOptionViolation[] = [];
  const conflict = (option: BytesOptionName, other: BytesOptionName, message: string): void => {
    found.push(Object.freeze({ rule: 'CONFLICT', option, other, message }));
  };
  const judgeRange = (option: BytesOptionName, value: number | undefined): void => {
    if (value !== undefined && (value < 0 || value > MOST_LENGTH)) {
      const why =
        value < 0
          ? 'no number of octets is negative'
          : `a format admits at most ${String(MOST_LENGTH)} octets`;
      found.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option,
          message: `${option} is ${String(value)}, and ${why}`,
        }),
      );
    }
  };
  const admitsNothing = (
    option: BytesOptionName,
    value: number,
    relation: string,
    other: BytesOptionName,
    bound: number,
  ): void => {
    conflict(
      option,
      other,
      `${option} ${String(value)} is ${relation} ${other} ${String(bound)}, so the format would admit nothing`,
    );
  };
  if (allowMissingPadding && encoding !== 'BASE64' && encoding !== 'BASE64URL') {
    conflict(
      'allowMissingPadding',
      'encoding',
      `allowMissingPadding is an option of base64 and base64url, and ${encoding.toLowerCase()} does not take it`,
    );
  }
  judgeRange('minLength', minLength);
  judgeRange('maxLength', maxLength);
  // A least past every range is told of that alone, and not of the default besides. Beside a
  // `length` the most is 128 MiB, which no `length` and no `minLength` in range is above.
  const most =
    maxLength ??
    (length === undefined && (minLength ?? 0) <= MOST_LENGTH ? USUAL_LENGTH : undefined);
  if (minLength !== undefined && most !== undefined && minLength > most) {
    admitsNothing('minLength', minLength, 'above', 'maxLength', most);
  }
  judgeRange('length', length);
  if (length !== undefined && minLength !== undefined && length < minLength) {
    admitsNothing('length', length, 'below', 'minLength', minLength);
  }
  if (length !== undefined && maxLength !== undefined && length > maxLength) {
    admitsNothing('length', length, 'above', 'maxLength', maxLength);
  }
  return found;
}

/**
 * Makes a format of `options`. With no option set it reads and writes base64 of at most 16 MiB of
 * octets, as {@link STANDARD_BYTES_FORMAT} does, with the library's own refusals.
 *
 * The options are copied: changing the object given changes no format made from it.
 *
 * @throws RangeError if the options admit nothing, in the words of the first of
 *   {@link bytesOptionViolations}
 * @throws TypeError if `options` is not an object, or an option is set and is not of its type
 */
export function bytesFormat(options: BytesFormatOptions = {}): BytesFormat {
  const set = given(options);
  const first = violations(set)[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const { encoding, length, allowMissingPadding: lenient, readRefusal, writeRefusal } = set;
  const minLength = set.minLength ?? 0;
  const maxLength = set.maxLength ?? (length === undefined ? USUAL_LENGTH : MOST_LENGTH);
  const resolved: ResolvedBytesFormatOptions = Object.freeze({
    encoding,
    ...(length === undefined ? {} : { length }),
    minLength,
    maxLength,
    allowMissingPadding: lenient,
  });

  const judge = (octets: number): BytesConstraint | undefined => {
    if (octets < minLength) {
      return 'MIN_LENGTH';
    }
    if (octets > maxLength) {
      return 'MAX_LENGTH';
    }
    return length !== undefined && octets !== length ? 'LENGTH' : undefined;
  };

  const bound = (constraint: BytesConstraint): number => {
    switch (constraint) {
      case 'MIN_LENGTH':
        return minLength;
      case 'MAX_LENGTH':
        return maxLength;
      case 'LENGTH':
        return length ?? 0;
    }
  };

  // A text of the encoding is ASCII, a code point to each unit, so its units alone say whether it
  // is admitted, and the code points are counted only of a text that is refused.
  const admits = (text: string, from: number, to: number): boolean =>
    judge(octetsOfSize(encoding, text, from, to, to - from)) === undefined;

  /** Why a text is refused: its constraint and figures, or its reason and index. */
  const whyNot = (
    text: string,
    from: number,
    to: number,
  ): Refusal | { readonly constraint: BytesConstraint; readonly count: number } | undefined => {
    const octets = octetsOfSize(encoding, text, from, to, codePointLength(text, from, to));
    const broken = judge(octets);
    return broken === undefined
      ? scan(encoding, text, from, to, undefined, lenient)
      : { constraint: broken, count: octets };
  };

  const decoded = (text: string, from: number, to: number): Uint8Array<ArrayBuffer> | undefined => {
    const octets = admits(text, from, to) ? count(encoding, text, from, to, lenient) : -1;
    if (octets < 0) {
      return undefined;
    }
    const array = new Uint8Array(octets);
    return scan(encoding, text, from, to, array, lenient) === undefined ? array : undefined;
  };

  const valid = (text: string, from: number, to: number): boolean =>
    admits(text, from, to) && scan(encoding, text, from, to, undefined, lenient) === undefined;

  /** The error the read refusal answers for a text refused. */
  const readRefused = (text: string, from: number, to: number): Error => {
    const why = whyNot(text, from, to);
    if (why === undefined) {
      return new Error('a text the scan admits was refused');
    }
    return 'constraint' in why
      ? readRefusal.length(text, from, to, format, why.constraint, why.count, bound(why.constraint))
      : readRefusal.syntax(text, from, to, format, why.reason, why.index);
  };

  const read = (text: string, from?: number, to?: number): Uint8Array<ArrayBuffer> => {
    const [start, end] = range(checkedText(text).length, from, to);
    const octets = decoded(text, start, end);
    if (octets === undefined) {
      throw readRefused(text, start, end);
    }
    return octets;
  };

  const tryRead = (
    text: string,
    from?: number,
    to?: number,
  ): Uint8Array<ArrayBuffer> | undefined => {
    if (!isText(text)) {
      return undefined;
    }
    const [start, end] = range(text.length, from, to);
    return decoded(text, start, end);
  };

  const readValue = <T>(text: string, value: BytesValue<T>, from?: number, to?: number): T => {
    checkedValue(value);
    return made(read(text, from, to), value);
  };

  const tryReadValue = <T>(
    text: string,
    value: BytesValue<T>,
    from?: number,
    to?: number,
  ): T | undefined => {
    checkedValue(value);
    const octets = tryRead(text, from, to);
    return octets === undefined ? undefined : made(octets, value);
  };

  const readString = (text: string, from?: number, to?: number): string => {
    const [start, end] = range(checkedText(text).length, from, to);
    if (!valid(text, start, end)) {
      throw readRefused(text, start, end);
    }
    return text.slice(start, end);
  };

  const tryReadString = (text: string, from?: number, to?: number): string | undefined => {
    if (!isText(text)) {
      return undefined;
    }
    const [start, end] = range(text.length, from, to);
    return valid(text, start, end) ? text.slice(start, end) : undefined;
  };

  const isValid = (text: string, from?: number, to?: number): boolean => {
    if (!isText(text)) {
      return false;
    }
    const [start, end] = range(text.length, from, to);
    return valid(text, start, end);
  };

  const writeOf = (octets: Uint8Array): string => {
    const broken = judge(octets.length);
    if (broken !== undefined) {
      throw writeRefusal.length(format, broken, octets.length, bound(broken));
    }
    return write(encoding, octets);
  };

  const writeString = (text: string): string => {
    if (valid(checkedText(text), 0, text.length)) {
      return text;
    }
    const why = whyNot(text, 0, text.length);
    if (why === undefined) {
      throw new Error('a text the scan admits was refused');
    }
    throw 'constraint' in why
      ? writeRefusal.length(format, why.constraint, why.count, bound(why.constraint))
      : writeRefusal.syntax(text, format, why.reason, why.index);
  };

  const format: BytesFormat = Object.freeze({
    options: resolved,
    read,
    tryRead,
    readValue,
    tryReadValue,
    readString,
    tryReadString,
    isValid,
    write: (octets: Uint8Array): string => writeOf(checkedOctets(octets)),
    writeParts: (octets: Uint8Array, from: number, to: number): string => {
      const snapshot = checkedOctets(octets);
      const [start, end] = range(snapshot.length, from, to);
      return writeOf(snapshot.subarray(start, end));
    },
    writeString,
    isWritable: (octets: Uint8Array): boolean => {
      const snapshot = octetsOf(octets);
      return snapshot !== undefined && judge(snapshot.length) === undefined;
    },
    isWritableParts: (octets: Uint8Array, from: number, to: number): boolean => {
      const snapshot = octetsOf(octets);
      if (snapshot === undefined) {
        return false;
      }
      const [start, end] = range(snapshot.length, from, to);
      return judge(end - start) === undefined;
    },
    isWritableString: (text: string): boolean => isValid(text),
  });
  return format;
}

/** The format of no option: base64, of at most 16 MiB of octets, with the library's refusals. */
export const STANDARD_BYTES_FORMAT: BytesFormat = bytesFormat();

/**
 * `[from, to)` of a text or an array of `length` units, `from` 0 and `to` the length where unset.
 * A range that is none is the caller's fault, and no refusal of what is read: it is not clamped,
 * as `slice` clamps, since a clamped range would read another text than the caller named.
 */
function range(length: number, from = 0, to = length): readonly [number, number] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > to || to > length) {
    throw new RangeError(
      `the range from ${String(from)} to ${String(to)} is not within ${String(length)} units`,
    );
  }
  return [from, to];
}

function checkedValue<T>(value: BytesValue<T>): BytesValue<T> {
  if (typeof value !== 'function') {
    throw new TypeError('value must be a function');
  }
  return value;
}

/** What `value` makes of the octets read, which is never `null` or `undefined`. */
function made<T>(octets: Uint8Array<ArrayBuffer>, value: BytesValue<T>): T {
  const answer = value(octets, 0, octets.length);
  if (answer === null || answer === undefined) {
    throw new TypeError('the value function answered no value');
  }
  return answer;
}

/** The options given, each checked to be of its type. */
function given(options: BytesFormatOptions): Given {
  const object: unknown = options;
  // An array, and a view of octets, has a `length`, which is no option.
  if (
    typeof object !== 'object' ||
    object === null ||
    Array.isArray(object) ||
    ArrayBuffer.isView(object)
  ) {
    throw new TypeError('options must be an object');
  }
  const lengths: Partial<Record<(typeof LENGTHS)[number], number>> = {};
  for (const option of LENGTHS) {
    const value: unknown = options[option];
    if (value === undefined) {
      continue;
    }
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      throw new TypeError(`${option} must be an integer`);
    }
    // Adding 0 makes the zero written -0 the zero every other is.
    lengths[option] = value + 0;
  }
  const given: unknown = options.encoding;
  const encoding = given === undefined ? 'BASE64' : checkedEncoding(given as BytesEncoding);
  const allow: unknown = options.allowMissingPadding;
  if (allow !== undefined && typeof allow !== 'boolean') {
    throw new TypeError('allowMissingPadding must be a boolean');
  }
  return {
    encoding,
    ...lengths,
    allowMissingPadding: allow === true,
    readRefusal: refusal(options.readRefusal, BYTES_READ_REFUSAL, 'readRefusal'),
    writeRefusal: refusal(options.writeRefusal, BYTES_WRITE_REFUSAL, 'writeRefusal'),
  };
}

/**
 * A refusal given, or the library's, as the format keeps it: each method read once from the
 * caller's object, where the format is made, checked to be a function, and held in a frozen record
 * that calls it with the caller's object as `this`. A getter of a method, or a method changed
 * after, changes nothing.
 */
function refusal<R extends BytesReadRefusal | BytesWriteRefusal>(
  given: R | undefined,
  library: R,
  name: string,
): R {
  // Only `undefined` is an absent refusal: `null` is no object, and is refused below.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const object: unknown = given === undefined ? library : given;
  const refused = () =>
    new TypeError(`${name} must be an object whose syntax and length are functions`);
  if (typeof object !== 'object' || object === null) {
    throw refused();
  }
  const record: Record<string, (...args: readonly unknown[]) => unknown> = {};
  for (const method of ['syntax', 'length']) {
    const fn: unknown = Reflect.get(object, method);
    if (typeof fn !== 'function') {
      throw refused();
    }
    record[method] = (...args: readonly unknown[]): unknown =>
      Reflect.apply(fn as (...args: readonly unknown[]) => unknown, object, args);
  }
  return Object.freeze(record) as unknown as R;
}
