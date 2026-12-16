import { describe, expect, it } from 'vitest';
import {
  BytesConstraintError,
  bytesParser,
  type BytesParserError,
  bytesRefusal,
  BytesSyntaxError,
  isBytesParserError,
  isValidBytes,
  parseBytes,
  tryParseBytes,
} from '../src/index.js';

/**
 * Every refusal of a read is one of the kinds of `BytesParserError`, each keeping its host
 * superclass, and `isBytesParserError` tells them from every other value.
 */

function thrown(read: () => unknown): unknown {
  try {
    read();
  } catch (e) {
    return e;
  }
  throw new Error('nothing was thrown');
}

/** What a caller writes over the union: `instanceof` narrows it to each kind. */
function said(error: BytesParserError): string {
  if (error instanceof BytesSyntaxError) return error.reason;
  return `${error.constraint} ${String(error.bound)}`;
}

describe('a syntax refusal', () => {
  const text = 'TW$=';

  it('is a BytesSyntaxError, a SyntaxError, through every entry point', () => {
    const error = thrown(() => parseBytes(text, 'BASE64'));
    expect(error).toBeInstanceOf(BytesSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(isBytesParserError(error)).toBe(true);
    const parser = bytesParser('BASE64', { maxLength: 4 });
    expect(thrown(() => parser.parse(text))).toBeInstanceOf(BytesSyntaxError);
    expect(tryParseBytes(text, 'BASE64')).toBeUndefined();
    expect(isValidBytes(text, 'BASE64')).toBe(false);
    expect(parser.tryParse(text)).toBeUndefined();
    expect(parser.isValid(text)).toBe(false);
    expect(bytesRefusal(text, 'BASE64')).toEqual({ reason: 'CHARACTER', index: 2 });
    expect(parser.refusal(text)).toEqual({ reason: 'CHARACTER', index: 2 });
    expect(said(error as BytesParserError)).toBe('CHARACTER');
  });
});

describe('a constraint refusal', () => {
  // `00ff` is two octets of base16.
  const text = '00ff';
  const CASES = [
    [{ minLength: 3 }, 'MIN_LENGTH', 3],
    [{ maxLength: 1 }, 'MAX_LENGTH', 1],
    [{ length: 5 }, 'LENGTH', 5],
  ] as const;

  it.each(CASES)(
    'by %j is a BytesConstraintError, a RangeError, through every entry point',
    (options, constraint, bound) => {
      const parser = bytesParser('BASE16', options);
      const error = thrown(() => parser.parse(text));
      expect(error).toBeInstanceOf(BytesConstraintError);
      expect(error).toBeInstanceOf(RangeError);
      expect(isBytesParserError(error)).toBe(true);
      expect(error).toMatchObject({ constraint, count: 2, bound });
      expect(parser.refusal(text)).toStrictEqual({ constraint, count: 2, bound });
      expect(parser.tryParse(text)).toBeUndefined();
      expect(parser.isValid(text)).toBe(false);
      expect(parser.violation(new Uint8Array(2))).toBe(constraint);
      expect(said(error as BytesParserError)).toBe(`${constraint} ${String(bound)}`);
    },
  );

  it('past the default maxLength carries that bound, from the functions too', () => {
    const text = 'A'.repeat(16_777_218);
    const refusal = { constraint: 'MAX_LENGTH', count: 8_388_609, bound: 8_388_608 };
    const small = bytesParser('BASE16', { maxLength: 8_388_608 });
    expect(small.refusal(text)).toStrictEqual(refusal);
    expect(thrown(() => small.parse(text))).toMatchObject(refusal);
    const most = 'A'.repeat(33_554_434);
    expect(bytesRefusal(most, 'BASE16')).toStrictEqual({
      constraint: 'MAX_LENGTH',
      count: 16_777_217,
      bound: 16_777_216,
    });
    expect(thrown(() => parseBytes(most, 'BASE16'))).toMatchObject({ bound: 16_777_216 });
  });
});

describe('isBytesParserError', () => {
  it('is false for every other value, and never throws', () => {
    const others: unknown[] = [
      new Error('x'),
      new RangeError('x'),
      new SyntaxError('x'),
      thrown(() => parseBytes(42 as unknown as string, 'BASE64')),
      thrown(() => bytesParser('BASE64', { length: -1 })),
      { reason: 'LENGTH' },
      bytesRefusal('TWE', 'BASE64'),
      'BytesSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isBytesParserError(other)).toBe(false);
  });
});
