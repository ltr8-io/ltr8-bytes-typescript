import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  bytesFormat,
  bytesOptionViolations,
  type BytesEncoding,
  type BytesSyntaxReason,
} from '../src/index.js';
import { formatOf, outcome } from './support.js';

/**
 * Each reason each encoding gives, with the index it names: the first rule the text breaks in
 * the order its encoding judges, its length before any character.
 */
const REFUSALS: readonly (readonly [
  BytesEncoding,
  string,
  BytesSyntaxReason,
  number | undefined,
])[] = [
  // A length is counted in code points, and names no index.
  ['BASE64', 'TW\u{1f600}', 'LENGTH', undefined],
  ['BASE16', '\u{1f600}', 'LENGTH', undefined],
  ['BASE16', 'a\u{1f600}', 'CHARACTER', 1],
  ['BASE64', 'TWE', 'LENGTH', undefined],
  ['BASE64', 'TWFuT', 'LENGTH', undefined],
  ['BASE64', 'TW$=', 'CHARACTER', 2],
  ['BASE64', ' TWFu', 'LENGTH', undefined],
  ['BASE64', 'TWFu TWE', 'CHARACTER', 4],
  ['BASE64', 'TW\nF', 'CHARACTER', 2],
  ['BASE64', '-_==', 'CHARACTER', 0],
  // LATIN SMALL LETTER E WITH ACUTE, then GRINNING FACE, which is two UTF-16 units.
  ['BASE64', 'TW\u00e9=', 'CHARACTER', 2],
  ['BASE64', 'TW\u{1f600}A', 'CHARACTER', 2],
  ['BASE64', 'TWE=$$$$', 'TRAILING', 4],
  // A character of two units before the index, which is a unit more than it is in code points.
  ['BASE32', '\u{1f600}AAAAA==', 'PADDING', 7],
  ['BASE64', '====', 'PADDING', 0],
  ['BASE64', 'TWFu====', 'PADDING', 4],
  ['BASE64', 'T===', 'PADDING', 1],
  ['BASE64', 'T=$$', 'PADDING', 1],
  ['BASE64', 'TW=A', 'PADDING', 2],
  ['BASE64', 'TW=$', 'PADDING', 2],
  ['BASE64', 'TQ==TWFu', 'TRAILING', 4],
  ['BASE64', 'TWE=TWFu', 'TRAILING', 4],
  ['BASE64', 'TWE====A', 'TRAILING', 4],
  ['BASE64URL', 'TWE', 'LENGTH', undefined],
  ['BASE64URL', '+/==', 'CHARACTER', 0],
  ['BASE64URL', '-_+=', 'CHARACTER', 2],
  ['BASE64URL', 'T===', 'PADDING', 1],
  ['BASE64URL', '-_==-_-_', 'TRAILING', 4],
  ['BASE32', 'MY=====', 'LENGTH', undefined],
  ['BASE32', 'MZXW6Y==', 'PADDING', 6],
  ['BASE32', 'M=======', 'PADDING', 1],
  ['BASE32', '========', 'PADDING', 0],
  ['BASE32', 'MZXW6YTB========', 'PADDING', 8],
  ['BASE32', '$=======', 'PADDING', 1],
  ['BASE32', 'my======', 'CHARACTER', 0],
  ['BASE32', 'MZ=W6YTB', 'CHARACTER', 2],
  ['BASE32', 'MY======MZXW6YTB', 'CHARACTER', 2],
  ['BASE32', 'MZXW6YT1', 'CHARACTER', 7],
  // LATIN CAPITAL LETTER E WITH ACUTE.
  ['BASE32', 'MZXW6YT\u00c9', 'CHARACTER', 7],
  ['BASE16', 'abc', 'LENGTH', undefined],
  ['BASE16', 'zz', 'CHARACTER', 0],
  ['BASE16', 'az', 'CHARACTER', 1],
  ['BASE16', 'ab==', 'CHARACTER', 2],
  ['BASE16', 'ab cd', 'LENGTH', undefined],
  ['BASE16', 'ab c', 'CHARACTER', 2],
  // FULLWIDTH DIGIT ZERO and ONE.
  ['BASE16', '\uff10\uff11', 'CHARACTER', 0],
  // A character either side of each range of an alphabet.
  ['BASE64', 'TW@=', 'CHARACTER', 2],
  ['BASE64', 'TW[=', 'CHARACTER', 2],
  ['BASE64', 'TW`=', 'CHARACTER', 2],
  ['BASE64', 'TW{=', 'CHARACTER', 2],
  ['BASE64', 'TW:=', 'CHARACTER', 2],
  ['BASE64', 'TW.=', 'CHARACTER', 2],
  ['BASE32', 'MZXW6YT8', 'CHARACTER', 7],
  ['BASE32', 'MZXW6YT0', 'CHARACTER', 7],
  ['BASE32', 'MZXW6YT@', 'CHARACTER', 7],
  ['BASE32', 'MZXW6YT[', 'CHARACTER', 7],
  ['BASE16', '0g', 'CHARACTER', 1],
  ['BASE16', '0G', 'CHARACTER', 1],
  ['BASE16', '/0', 'CHARACTER', 0],
  ['BASE16', ':0', 'CHARACTER', 0],
  ['BASE16', '0x12', 'CHARACTER', 1],
  // The halves of a pair, each on its own, and a character whose unit ends in an ASCII letter's.
  ['BASE64', 'TW\ud83dA', 'CHARACTER', 2],
  ['BASE64', 'TWF\ude00', 'CHARACTER', 3],
  ['BASE64', 'TWF\u0141', 'CHARACTER', 3],
  ['BASE16', '\u0130\u0131', 'CHARACTER', 0],
  // A line break before, within and after.
  ['BASE64', '\nTWE', 'CHARACTER', 0],
  ['BASE64', 'TWFu\r\nTQ', 'CHARACTER', 4],
  ['BASE64', 'TWFuTWE\n', 'CHARACTER', 7],
  // Padding left off, and padding alone.
  ['BASE64', 'TQ', 'LENGTH', undefined],
  ['BASE64', '=', 'LENGTH', undefined],
  ['BASE64', '==', 'LENGTH', undefined],
  ['BASE64URL', '====', 'PADDING', 0],
  ['BASE32', 'MY', 'LENGTH', undefined],
  ['BASE32', 'MZXW6YTBOI', 'LENGTH', undefined],
  ['BASE16', '=', 'LENGTH', undefined],
  ['BASE16', '==', 'CHARACTER', 0],
];

describe('a text that is not of its encoding', () => {
  it.each(REFUSALS)('in %s, %j is refused for %s at index %s', (encoding, text, reason, index) => {
    const expected = index === undefined ? reason : `${reason} ${String(index)}`;
    expect(outcome(() => formatOf(encoding).read(text))).toBe(expected);
    expect(outcome(() => formatOf(encoding).readString(text))).toBe(expected);
    expect(outcome(() => formatOf(encoding).readValue(text, () => 0))).toBe(expected);
    expect(outcome(() => formatOf(encoding).writeString(text))).toBe(expected);
  });

  // The range is a part of a larger text, each side of it a character the encoding refuses, and
  // its index counts from the larger text's start.
  it.each(REFUSALS)(
    'in %s, %j is refused alike as a range of a text',
    (encoding, text, reason, index) => {
      const larger = `\u{1f600}${text}=\u{1f600}`;
      const expected = index === undefined ? reason : `${reason} ${String(index + 2)}`;
      const to = 2 + text.length;
      expect(outcome(() => formatOf(encoding).read(larger, 2, to))).toBe(expected);
      expect(outcome(() => formatOf(encoding).readString(larger, 2, to))).toBe(expected);
      expect(formatOf(encoding).isValid(larger, 2, to)).toBe(false);
      expect(formatOf(encoding).tryRead(larger, 2, to)).toBeUndefined();
      expect(formatOf(encoding).tryReadString(larger, 2, to)).toBeUndefined();
    },
  );

  it.each(REFUSALS)('in %s, %j is not valid and reads as nothing', (encoding, text) => {
    expect(formatOf(encoding).isValid(text)).toBe(false);
    expect(formatOf(encoding).tryRead(text)).toBeUndefined();
    expect(formatOf(encoding).tryReadValue(text, () => 0)).toBeUndefined();
    expect(formatOf(encoding).tryReadString(text)).toBeUndefined();
    expect(formatOf(encoding).isWritableString(text)).toBe(false);
  });

  it('the table holds every reason each encoding gives', () => {
    const expected: Record<BytesEncoding, BytesSyntaxReason[]> = {
      BASE64: ['CHARACTER', 'LENGTH', 'PADDING', 'TRAILING'],
      BASE64URL: ['CHARACTER', 'LENGTH', 'PADDING', 'TRAILING'],
      BASE32: ['CHARACTER', 'LENGTH', 'PADDING'],
      BASE16: ['CHARACTER', 'LENGTH'],
    };
    for (const encoding of BYTES_ENCODINGS) {
      const given = new Set(REFUSALS.filter((row) => row[0] === encoding).map((row) => row[2]));
      expect([...given].sort(), encoding).toEqual(expected[encoding]);
    }
  });

  /** A text is scanned at every length, so a long one names its character as a short one does. */
  it.each(['BASE64', 'BASE64URL'] as const)(
    'in %s, a text of any length names the character that is out of place',
    (encoding) => {
      for (const length of [19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 4096, 40_000]) {
        const text = `${'A'.repeat(length - 4)}A$AA`;
        const whole = length % 4 === 0;
        expect(
          outcome(() => formatOf(encoding).read(text)),
          String(length),
        ).toBe(whole ? `CHARACTER ${String(length - 3)}` : 'LENGTH');
        expect(formatOf(encoding).isValid(text)).toBe(false);
        expect(formatOf(encoding).tryRead(text)).toBeUndefined();
      }
      expect(outcome(() => formatOf(encoding).read(`${'A'.repeat(20)}TW=A`))).toBe('PADDING 22');
    },
  );

  it('refuses with a SyntaxError named for what it is', () => {
    expect(() => formatOf('BASE64').read('TWE')).toThrow(SyntaxError);
    expect(() => formatOf('BASE64').read('TWE')).toThrow(
      expect.objectContaining({ name: 'BytesSyntaxError' }),
    );
  });
});

describe('an argument of the wrong type', () => {
  const notStrings: readonly unknown[] = [undefined, null, 12345, {}, new Uint8Array(4)];

  it.each(notStrings)(
    'a text that is %j is a TypeError to a read, a read of the text as given and a write, and to no quiet read',
    (value) => {
      const text = value as string;
      const refused = new TypeError('text must be a string');
      const bounded = bytesFormat({ encoding: 'BASE16', minLength: 0, maxLength: 8 });
      expect(() => formatOf('BASE64').read(text)).toThrow(refused);
      expect(() => formatOf('BASE16').read(text)).toThrow(refused);
      expect(() => bounded.read(text)).toThrow(refused);
      expect(() => bounded.readString(text)).toThrow(refused);
      expect(() => bounded.readValue(text, () => 0)).toThrow(refused);
      expect(() => bounded.writeString(text)).toThrow(refused);
      for (const encoding of BYTES_ENCODINGS) {
        expect(formatOf(encoding).tryRead(text)).toBeUndefined();
        expect(formatOf(encoding).isValid(text)).toBe(false);
        expect(formatOf(encoding).tryReadString(text)).toBeUndefined();
        expect(formatOf(encoding).tryReadValue(text, () => 0)).toBeUndefined();
        expect(formatOf(encoding).isWritableString(text)).toBe(false);
      }
      expect(bounded.tryRead(text)).toBeUndefined();
      expect(bounded.isValid(text)).toBe(false);
    },
  );

  it('a text that is not a string is not read as the string it would convert to', () => {
    // Each converts to a text of the encoding: 'abcd', '1234' or the empty text.
    const convertible: readonly unknown[] = [
      { toString: () => 'abcd' },
      1234,
      [],
      ['abcd'],
      new String('abcd'),
    ];
    for (const value of convertible) {
      const text = value as string;
      expect(formatOf('BASE16').tryRead(text)).toBeUndefined();
      expect(formatOf('BASE16').isValid(text)).toBe(false);
      expect(formatOf('BASE16').tryReadString(text)).toBeUndefined();
      expect(() => formatOf('BASE16').read(text)).toThrow(TypeError);
      expect(() => formatOf('BASE16').writeString(text)).toThrow(TypeError);
    }
  });

  const notEncodings: readonly unknown[] = [null, 'base64', 'HEX', 'BASE58', 64];

  it.each(notEncodings)('an encoding that is %j is a TypeError, and makes no format', (value) => {
    const encoding = value as BytesEncoding;
    const refused = new TypeError('encoding must be one of BASE64, BASE64URL, BASE32, BASE16');
    expect(() => bytesFormat({ encoding })).toThrow(refused);
    expect(() => bytesOptionViolations({ encoding })).toThrow(refused);
  });

  it('an encoding left out is base64', () => {
    expect(bytesFormat({}).options.encoding).toBe('BASE64');
    expect(bytesFormat({ encoding: undefined } as never).options.encoding).toBe('BASE64');
  });
});

describe('a refusal that names no position', () => {
  it('has no index, where one that names a position has', () => {
    const refusals = ['TWE', 'TW$='].map((text) => {
      try {
        formatOf('BASE64').read(text);
      } catch (e) {
        return e;
      }
      return undefined;
    });
    expect(refusals.map((e) => (e instanceof Error ? 'index' in e : undefined))).toEqual([
      false,
      true,
    ]);
  });
});
