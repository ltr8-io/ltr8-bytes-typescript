import { describe, expect, it } from 'vitest';
import {
  BytesConstraintError,
  bytesFormat,
  type BytesParserError,
  BytesSyntaxError,
  isBytesParserError,
} from '../src/index.js';
import { formatOf, refusalOf } from './support.js';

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
    const error = thrown(() => formatOf('BASE64').read(text));
    expect(error).toBeInstanceOf(BytesSyntaxError);
    expect(error).toBeInstanceOf(SyntaxError);
    expect(isBytesParserError(error)).toBe(true);
    const format = bytesFormat({ encoding: 'BASE64', maxLength: 4 });
    expect(thrown(() => format.read(text))).toBeInstanceOf(BytesSyntaxError);
    expect(formatOf('BASE64').tryRead(text)).toBeUndefined();
    expect(formatOf('BASE64').isValid(text)).toBe(false);
    expect(format.tryRead(text)).toBeUndefined();
    expect(format.isValid(text)).toBe(false);
    expect(refusalOf(formatOf('BASE64'), text)).toEqual({ reason: 'CHARACTER', index: 2 });
    expect(refusalOf(format, text)).toEqual({ reason: 'CHARACTER', index: 2 });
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
      const format = bytesFormat({ encoding: 'BASE16', ...options });
      const error = thrown(() => format.read(text));
      expect(error).toBeInstanceOf(BytesConstraintError);
      expect(error).toBeInstanceOf(RangeError);
      expect(isBytesParserError(error)).toBe(true);
      expect(error).toMatchObject({ constraint, count: 2, bound });
      expect(refusalOf(format, text)).toStrictEqual({ constraint, count: 2, bound });
      expect(format.tryRead(text)).toBeUndefined();
      expect(format.isValid(text)).toBe(false);
      expect(format.isWritable(new Uint8Array(2))).toBe(false);
      expect(thrown(() => format.write(new Uint8Array(2)))).toMatchObject({
        constraint,
        count: 2,
        bound,
      });
      expect(said(error as BytesParserError)).toBe(`${constraint} ${String(bound)}`);
    },
  );

  it('past the default maxLength carries that bound, from the functions too', () => {
    const text = 'A'.repeat(16_777_218);
    const refusal = { constraint: 'MAX_LENGTH', count: 8_388_609, bound: 8_388_608 };
    const small = bytesFormat({ encoding: 'BASE16', maxLength: 8_388_608 });
    expect(refusalOf(small, text)).toStrictEqual(refusal);
    expect(thrown(() => small.read(text))).toMatchObject(refusal);
    const most = 'A'.repeat(33_554_434);
    expect(refusalOf(formatOf('BASE16'), most)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      count: 16_777_217,
      bound: 16_777_216,
    });
    expect(thrown(() => formatOf('BASE16').read(most))).toMatchObject({ bound: 16_777_216 });
  });
});

describe('isBytesParserError', () => {
  it('is false for every other value, and never throws', () => {
    const others: unknown[] = [
      new Error('x'),
      new RangeError('x'),
      new SyntaxError('x'),
      thrown(() => formatOf('BASE64').read(42 as unknown as string)),
      thrown(() => bytesFormat({ encoding: 'BASE64', length: -1 })),
      { reason: 'LENGTH' },
      refusalOf(formatOf('BASE64'), 'TWE'),
      'BytesSyntaxError',
      0,
      null,
      undefined,
    ];
    for (const other of others) expect(isBytesParserError(other)).toBe(false);
  });
});
