import { checkedEncoding, checkedOctets, checkedText, isText } from './checks.js';
import {
  BytesConstraintError,
  BytesSyntaxError,
  type BytesConstraint,
  type BytesConstraintRefusal,
  type BytesRefusal,
  type BytesSyntaxRefusal,
} from './errors.js';
import { codePointLength } from '@ltr8/unicode-units';
import { count, LABEL, octetsOfSize, scan, type BytesEncoding } from './rfc4648.js';

/** The `maxLength` of a parser that is given neither it nor `length`: 16 MiB. */
const USUAL_LENGTH = 16_777_216;

/** The most octets an option may state: 128 MiB. */
const MOST_LENGTH = 134_217_728;

/**
 * The numbers of octets a parser admits. Each is an integer of 0 to 134,217,728, which is 128 MiB,
 * and that and the default of `maxLength` are the library's own bounds and no standard's.
 *
 * The options count octets, never characters: four characters are three octets in base64 and two
 * in base16. A text is judged by the number its size in code points and its padding give, before
 * any of it is read.
 */
export interface BytesParserOptions {
  /** The exact number of octets admitted. It takes no `maxLength` beside it. */
  readonly length?: number;
  /** The fewest octets admitted: more than 16 MiB only with a `maxLength` of as many. */
  readonly minLength?: number;
  /** The most octets admitted. Default 16,777,216, which is 16 MiB, where `length` is not set. */
  readonly maxLength?: number;
}

/**
 * What is wrong with options that make no parser, as {@link bytesOptionViolations} reports it:
 *
 * - `OUT_OF_RANGE`: {@link BytesOptionViolation.option} is negative, or above 128 MiB.
 * - `CONFLICT`: the option and {@link BytesOptionViolation.other} admit no number between them:
 *   `minLength` above `maxLength`, set or by default, or `length` below `minLength` or above
 *   `maxLength`.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type BytesOptionRule = 'OUT_OF_RANGE' | 'CONFLICT';

/** One reason options make no parser, as frozen plain data. */
export interface BytesOptionViolation {
  /** What is wrong. */
  readonly rule: BytesOptionRule;
  /** The option at fault, named as the options object spells it. */
  readonly option: keyof BytesParserOptions;
  /** For `CONFLICT`: the option it admits no number with. Absent otherwise. */
  readonly other?: keyof BytesParserOptions;
  /** The index of a list entry at fault: never present, no option being a list. */
  readonly index?: number;
  /** The violation in words, for reading: it may change. */
  readonly message: string;
}

/**
 * Reads octets as its encoding is read and judges how many there are against its options: made
 * by {@link bytesParser}. It is frozen, holds no state, and each function of it may be called
 * apart from it.
 *
 * The count is judged first, in the order `MIN_LENGTH`, `MAX_LENGTH`, `LENGTH`, the bounds before
 * the exact length. It is known from the text's size and its padding, so a text holding the wrong
 * number is refused for that, whatever else is wrong with it, before a character of it is read.
 */
export interface BytesParser {
  /** The encoding the parser reads. */
  readonly encoding: BytesEncoding;

  /**
   * The options the parser was made with, each present only where it was set, and `maxLength` at
   * its default where neither it nor `length` was; frozen.
   */
  readonly options: BytesParserOptions;

  /**
   * The octets `text` spells, if the options admit their number.
   *
   * @returns the octets, in a new array over a buffer of its own, which the caller may change
   * @throws BytesConstraintError if an option refuses the number of octets the text holds
   * @throws BytesSyntaxError if the options admit it and the text is not of the encoding
   * @throws TypeError if `text` is not a string
   */
  readonly parse: (text: string) => Uint8Array<ArrayBuffer>;

  /**
   * The octets `text` spells, in a new array, or `undefined` where the text is not of the
   * encoding or an option refuses them. It never throws: a `text` that is not a string is
   * answered `undefined` too.
   */
  readonly tryParse: (text: string) => Uint8Array<ArrayBuffer> | undefined;

  /**
   * Whether {@link parse} would return octets. No array is made, and it never throws: a `text`
   * that is not a string is answered `false`.
   */
  readonly isValid: (text: string) => boolean;

  /**
   * Why {@link parse} would refuse `text`, as data and without an error made, or `undefined`
   * where it would return octets: where an option refuses the number of octets, the constraint,
   * the count and the bound a `BytesConstraintError` states, and where the text is not of the
   * encoding, the reason and the index a `BytesSyntaxError` states. No array is made, and the
   * answer is frozen.
   *
   * @throws TypeError if `text` is not a string
   */
  readonly refusal: (text: string) => BytesRefusal | undefined;

  /**
   * The first option the number of `octets` breaks, or `undefined` where every one admits it.
   * Only the array's length is read.
   *
   * @throws TypeError if `octets` is not a `Uint8Array`
   */
  readonly violation: (octets: Uint8Array) => BytesConstraint | undefined;
}

const OPTIONS = Object.freeze(['minLength', 'maxLength', 'length'] as const);

/**
 * Every reason `options` admit no number of octets, in the order they are judged: `minLength` out
 * of its range, `maxLength` out of its range, `minLength` above `maxLength`, `length` out of its
 * range, `length` below `minLength`, `length` above `maxLength`. Empty where {@link bytesParser}
 * makes a parser of them.
 *
 * @returns a new array of frozen violations, which the caller may change
 * @throws TypeError if `options` is not an object, or an option is set and is not an integer
 */
export function bytesOptionViolations(options: BytesParserOptions = {}): BytesOptionViolation[] {
  const { length, minLength, maxLength } = given(options);
  const violations: BytesOptionViolation[] = [];
  const judgeRange = (option: keyof BytesParserOptions, value: number | undefined): void => {
    if (value !== undefined && (value < 0 || value > MOST_LENGTH)) {
      const why =
        value < 0
          ? 'no number of octets is negative'
          : `a parser admits at most ${String(MOST_LENGTH)} octets`;
      violations.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option,
          message: `${option} is ${String(value)}, and ${why}`,
        }),
      );
    }
  };
  const admitsNothing = (
    option: keyof BytesParserOptions,
    value: number,
    relation: string,
    other: keyof BytesParserOptions,
    bound: number,
  ): void => {
    violations.push(
      Object.freeze({
        rule: 'CONFLICT',
        option,
        other,
        message: `${option} ${String(value)} is ${relation} ${other} ${String(bound)}, so the parser would admit nothing`,
      }),
    );
  };
  judgeRange('minLength', minLength);
  judgeRange('maxLength', maxLength);
  // A least past every range is told of that alone, and not of the default besides.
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
  return violations;
}

/**
 * Makes a parser of `encoding` that admits only the numbers of octets `options` give. With no
 * option set it admits at most 16 MiB, and reads as `parseBytes`, `tryParseBytes` and
 * `isValidBytes` do.
 *
 * The options are copied: changing the object given changes no parser made from it.
 *
 * @throws RangeError if the options admit no number of octets, in the words of the first of
 *   {@link bytesOptionViolations}
 * @throws TypeError if `encoding` is not one of the four, `options` is not an object, or an
 *   option is set and is not an integer
 */
export function bytesParser(
  encoding: BytesEncoding,
  options: BytesParserOptions = {},
): BytesParser {
  checkedEncoding(encoding);
  const set = given(options);
  const first = bytesOptionViolations(set)[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const settled: BytesParserOptions =
    set.length === undefined && set.maxLength === undefined
      ? Object.freeze({ ...set, maxLength: USUAL_LENGTH })
      : set;
  const { length, minLength, maxLength } = settled;

  const judge = (octets: number): BytesConstraint | undefined => {
    if (minLength !== undefined && octets < minLength) {
      return 'MIN_LENGTH';
    }
    if (maxLength !== undefined && octets > maxLength) {
      return 'MAX_LENGTH';
    }
    return length !== undefined && octets !== length ? 'LENGTH' : undefined;
  };

  const bound = (constraint: BytesConstraint): number => {
    switch (constraint) {
      case 'MIN_LENGTH':
        return minLength ?? 0;
      case 'MAX_LENGTH':
        return maxLength ?? 0;
      case 'LENGTH':
        return length ?? 0;
    }
  };

  // A text of the encoding is ASCII, a code point to each unit, so its units alone say whether it
  // is admitted, and the code points are counted only of a text that is refused.
  const admits = (text: string): boolean =>
    judge(octetsOfSize(encoding, text, text.length)) === undefined;

  const whyNot = (
    text: string,
  ): BytesSyntaxRefusal | (BytesConstraintRefusal & { readonly bound: number }) | undefined => {
    const octets = octetsOfSize(encoding, text, codePointLength(text));
    const broken = judge(octets);
    return broken === undefined
      ? scan(encoding, text, undefined)
      : { constraint: broken, count: octets, bound: bound(broken) };
  };

  const tryParse = (text: string): Uint8Array<ArrayBuffer> | undefined => {
    const octets = isText(text) && admits(text) ? count(encoding, text) : -1;
    if (octets < 0) {
      return undefined;
    }
    const decoded = new Uint8Array(octets);
    return scan(encoding, text, decoded) === undefined ? decoded : undefined;
  };

  const isValid = (text: string): boolean =>
    isText(text) && admits(text) && scan(encoding, text, undefined) === undefined;

  return Object.freeze({
    encoding,
    options: settled,
    parse(text: string): Uint8Array<ArrayBuffer> {
      const decoded = tryParse(checkedText(text));
      if (decoded !== undefined) {
        return decoded;
      }
      const refusal = whyNot(text);
      if (refusal === undefined) {
        throw new Error(`a text of ${LABEL[encoding]} was refused`);
      }
      if ('constraint' in refusal) {
        throw new BytesConstraintError(refusal.constraint, refusal.count, refusal.bound);
      }
      throw new BytesSyntaxError(encoding, refusal.reason, refusal.index, text);
    },
    tryParse,
    isValid,
    refusal(text: string): BytesRefusal | undefined {
      const refusal = isValid(checkedText(text)) ? undefined : whyNot(text);
      return refusal === undefined ? undefined : Object.freeze(refusal);
    },
    violation(octets: Uint8Array): BytesConstraint | undefined {
      return judge(checkedOctets(octets).length);
    },
  });
}

/** The options that are set, each checked to be an integer, in a frozen object of its own. */
function given(options: BytesParserOptions): BytesParserOptions {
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
  const settled: { -readonly [K in keyof BytesParserOptions]: number } = {};
  for (const option of OPTIONS) {
    const value: unknown = options[option];
    if (value === undefined) {
      continue;
    }
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      throw new TypeError(`${option} must be an integer`);
    }
    // Adding 0 makes the zero written -0 the zero every other is.
    settled[option] = value + 0;
  }
  return Object.freeze(settled);
}
