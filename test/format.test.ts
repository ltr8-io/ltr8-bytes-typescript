import { describe, expect, it, vi } from 'vitest';
import {
  BYTES_ENCODINGS,
  BytesConstraintError,
  bytesFormat,
  bytesOptionViolations,
  BytesSyntaxError,
  STANDARD_BYTES_FORMAT,
  type BytesConstraint,
  type BytesFormat,
  type BytesFormatOptions,
  type BytesOptionViolation,
} from '../src/index.js';
import {
  ALPHABET,
  below,
  characters,
  drawnText,
  formatOf,
  hex,
  outcome,
  QUANTUM,
  seeded,
} from './support.js';

/**
 * A format's options: what each admits and refuses, the order they are judged in, the options no
 * format is made of, and the format itself.
 */

/**
 * The constraint a write of `octets` is refused for, or `undefined` where it is written; the
 * checks of the write answer alike.
 */
function refusedWrite(format: BytesFormat, octets: Uint8Array): BytesConstraint | undefined {
  let found: BytesConstraint | undefined;
  try {
    format.write(octets);
  } catch (e) {
    if (!(e instanceof BytesConstraintError)) throw e;
    found = e.constraint;
  }
  expect(format.isWritable(octets)).toBe(found === undefined);
  expect(format.isWritableParts(octets, 0, octets.length)).toBe(found === undefined);
  return found;
}

function judged(
  format: BytesFormat,
  text: string,
  expected: BytesConstraint | undefined,
  count: number,
): void {
  if (expected === undefined) {
    expect(format.read(text), text).toHaveLength(count);
    expect(format.isValid(text), text).toBe(true);
    expect(format.tryRead(text), text).toHaveLength(count);
    expect(refusedWrite(format, new Uint8Array(count)), text).toBeUndefined();
    return;
  }
  expect(
    outcome(() => format.read(text)),
    text,
  ).toBe(`${expected} of ${String(count)}`);
  expect(format.isValid(text), text).toBe(false);
  expect(format.tryRead(text), text).toBeUndefined();
  expect(refusedWrite(format, new Uint8Array(count)), text).toBe(expected);
}

const UNSET = { minLength: 0, maxLength: 16_777_216, allowMissingPadding: false } as const;

describe('a format with no option set', () => {
  it('is base64, and is the standard format', () => {
    expect(STANDARD_BYTES_FORMAT.options).toEqual({ encoding: 'BASE64', ...UNSET });
    expect(bytesFormat().options).toEqual(STANDARD_BYTES_FORMAT.options);
    expect(bytesFormat({}).options).toEqual(STANDARD_BYTES_FORMAT.options);
    expect(Object.isFrozen(STANDARD_BYTES_FORMAT)).toBe(true);
  });

  it.each(BYTES_ENCODINGS)('in %s, reads as the format of its encoding alone does', (encoding) => {
    const format = bytesFormat({ encoding: encoding, maxLength: 16_777_216 });
    expect(format.options).toEqual({ encoding, ...UNSET });
    expect(bytesFormat({ encoding: encoding }).options).toEqual({ encoding, ...UNSET });
    const random = seeded(BYTES_ENCODINGS.indexOf(encoding) + 1);
    const pool = [...characters(ALPHABET[encoding]), '=', '$'];
    for (let n = 0; n < 2_000; n++) {
      const text = drawnText(random, QUANTUM[encoding] * below(random, 4), pool);
      const read = formatOf(encoding).tryRead(text);
      expect(format.isValid(text), text).toBe(read !== undefined);
      expect(
        outcome(() => format.read(text)),
        text,
      ).toBe(outcome(() => formatOf(encoding).read(text)));
      if (encoding === 'BASE64') {
        expect(outcome(() => STANDARD_BYTES_FORMAT.read(text))).toBe(
          outcome(() => format.read(text)),
        );
      }
      expect(refusedWrite(format, read ?? new Uint8Array(0))).toBeUndefined();
    }
  });
});

describe('the options of a format', () => {
  it('each admits its counts and refuses the rest', () => {
    const exact = bytesFormat({ encoding: 'BASE16', length: 2 });
    const atLeast = bytesFormat({ encoding: 'BASE16', minLength: 2 });
    const atMost = bytesFormat({ encoding: 'BASE16', maxLength: 2 });
    ['', 'aa', 'aabb', 'aabbcc'].forEach((text, count) => {
      judged(exact, text, count === 2 ? undefined : 'LENGTH', count);
      judged(atLeast, text, count >= 2 ? undefined : 'MIN_LENGTH', count);
      judged(atMost, text, count <= 2 ? undefined : 'MAX_LENGTH', count);
    });
  });

  it('count octets, never characters', () => {
    judged(bytesFormat({ encoding: 'BASE64', length: 3 }), 'TWFu', undefined, 3);
    judged(bytesFormat({ encoding: 'BASE64', length: 4 }), 'TWFu', 'LENGTH', 3);
    judged(bytesFormat({ encoding: 'BASE64', length: 1 }), 'TQ==', undefined, 1);
    judged(bytesFormat({ encoding: 'BASE64', length: 2 }), 'TWE=', undefined, 2);
    judged(bytesFormat({ encoding: 'BASE64URL', length: 2 }), '-_8=', undefined, 2);
    judged(bytesFormat({ encoding: 'BASE32', length: 1 }), 'MY======', undefined, 1);
    judged(bytesFormat({ encoding: 'BASE32', length: 2 }), 'MZXQ====', undefined, 2);
    judged(bytesFormat({ encoding: 'BASE32', length: 3 }), 'MZXW6===', undefined, 3);
    judged(bytesFormat({ encoding: 'BASE32', length: 4 }), 'MZXW6YQ=', undefined, 4);
    judged(bytesFormat({ encoding: 'BASE32', length: 5 }), 'MZXW6YTB', undefined, 5);
    judged(bytesFormat({ encoding: 'BASE32', length: 8 }), 'MZXW6YTB', 'LENGTH', 5);
    judged(bytesFormat({ encoding: 'BASE16', length: 4 }), 'aabb', 'LENGTH', 2);
  });

  it('zero is an option', () => {
    judged(bytesFormat({ encoding: 'BASE64', length: 0 }), '', undefined, 0);
    judged(bytesFormat({ encoding: 'BASE64', length: 0 }), 'TQ==', 'LENGTH', 1);
    judged(bytesFormat({ encoding: 'BASE64', maxLength: 0 }), 'TQ==', 'MAX_LENGTH', 1);
    judged(bytesFormat({ encoding: 'BASE64', minLength: 0 }), '', undefined, 0);
    const zero = { encoding: 'BASE64', length: 0, ...UNSET, maxLength: 134_217_728 };
    expect(bytesFormat({ encoding: 'BASE64', length: 0 }).options).toEqual(zero);
    expect(bytesFormat({ encoding: 'BASE64', length: -0 }).options).toEqual(zero);
    expect(Object.is(bytesFormat({ length: -0 }).options.length, 0)).toBe(true);
  });

  it('are each taken to 128 MiB, and a length past 16 MiB needs no other', () => {
    judged(bytesFormat({ encoding: 'BASE64', maxLength: 134_217_728 }), 'TWFu', undefined, 3);
    judged(
      bytesFormat({ encoding: 'BASE64', minLength: 134_217_728, maxLength: 134_217_728 }),
      'TWFu',
      'MIN_LENGTH',
      3,
    );
    judged(bytesFormat({ encoding: 'BASE64', length: 134_217_728 }), 'TWFu', 'LENGTH', 3);
    expect(bytesFormat({ encoding: 'BASE64', length: 134_217_728 }).options).toEqual({
      encoding: 'BASE64',
      length: 134_217_728,
      ...UNSET,
      maxLength: 134_217_728,
    });
    judged(bytesFormat({ encoding: 'BASE64', minLength: 16_777_216 }), 'TWFu', 'MIN_LENGTH', 3);
  });

  /** A count outside both bounds and not the exact length is refused by the bound. */
  it('the bounds are judged before the exact length', () => {
    const all = bytesFormat({ encoding: 'BASE16', minLength: 2, maxLength: 4, length: 3 });
    judged(all, 'aa', 'MIN_LENGTH', 1);
    judged(all, 'aabbccddee', 'MAX_LENGTH', 5);
    judged(all, 'aabb', 'LENGTH', 2);
    judged(all, 'aabbccdd', 'LENGTH', 4);
    judged(all, 'aabbcc', undefined, 3);
  });

  /**
   * Text not of the encoding holds the octets its size and its padding give, and is refused for
   * them where an option does, and for what is wrong with it where none does.
   */
  it('the count is judged before the text', () => {
    for (const [encoding, text, count, reason] of [
      ['BASE64', 'TW$=', 2, 'CHARACTER 2'],
      ['BASE64', 'TQ==TWFu', 6, 'TRAILING 4'],
      ['BASE64', 'TWFuT', 3, 'LENGTH'],
      ['BASE64', 'TWFu====', 4, 'PADDING 4'],
      ['BASE64', '====', 1, 'PADDING 0'],
      ['BASE64', '=', 0, 'LENGTH'],
      ['BASE32', 'MZXW6Y==', 3, 'PADDING 6'],
      ['BASE32', 'mzxw6ytb', 5, 'CHARACTER 0'],
      ['BASE32', '========', 1, 'PADDING 0'],
      ['BASE32', '=======', 0, 'LENGTH'],
      ['BASE16', 'zz', 1, 'CHARACTER 0'],
      ['BASE16', 'ab==', 2, 'CHARACTER 2'],
      // The size is in code points: a character beyond ASCII counts one whatever its UTF-8, a
      // supplementary character one of its two units, and a lone surrogate one.
      ['BASE16', '\u007f\u007f', 1, 'CHARACTER 0'],
      ['BASE16', '\u0080\u0080', 1, 'CHARACTER 0'],
      ['BASE16', '\u07ff\u07ff', 1, 'CHARACTER 0'],
      ['BASE16', '\u0800\u0800', 1, 'CHARACTER 0'],
      ['BASE16', '\uffff\uffff', 1, 'CHARACTER 0'],
      ['BASE16', '\u{10000}\u{10000}', 1, 'CHARACTER 0'],
      ['BASE16', '\u{10ffff}a', 1, 'CHARACTER 0'],
      ['BASE16', '\ud800\ud800', 1, 'CHARACTER 0'],
      ['BASE16', 'a\udfff', 1, 'CHARACTER 1'],
      ['BASE16', '\udbff\udbff\udbff\udbff', 2, 'CHARACTER 0'],
      ['BASE16', '\u0800\u0800\u0800\u0800\u0800\u0800', 3, 'CHARACTER 0'],
      ['BASE64', 'TW\u00e9=', 2, 'CHARACTER 2'],
      ['BASE64', '\u{1f600}\u{1f600}\u{1f600}\u{1f600}', 3, 'CHARACTER 0'],
      ['BASE64URL', 'TWF\uffff', 3, 'CHARACTER 3'],
      [
        'BASE32',
        '\u{10000}\u{10000}\u{10000}\u{10000}\u{10000}\u{10000}\u{10000}\u{10000}',
        5,
        'CHARACTER 0',
      ],
      ['BASE32', 'MZXW6\u0800\u0800\u0800', 5, 'CHARACTER 5'],
    ] as const) {
      const said = `${encoding} ${JSON.stringify(text)}`;
      for (const options of [{ length: count }, { minLength: count, maxLength: count }] as const) {
        const format = bytesFormat({ encoding: encoding, ...options });
        expect(
          outcome(() => format.read(text)),
          said,
        ).toBe(reason);
      }
      judged(bytesFormat({ encoding: encoding, length: count + 1 }), text, 'LENGTH', count);
      judged(bytesFormat({ encoding: encoding, minLength: count + 1 }), text, 'MIN_LENGTH', count);
      if (count > 0) {
        judged(
          bytesFormat({ encoding: encoding, maxLength: count - 1 }),
          text,
          'MAX_LENGTH',
          count,
        );
      }
    }
  });

  it('a refusal is a RangeError that carries the count and names the option', () => {
    let refused: unknown;
    try {
      bytesFormat({ encoding: 'BASE32', minLength: 2 }).read('MY======');
    } catch (e) {
      refused = e;
    }
    expect(refused).toBeInstanceOf(BytesConstraintError);
    expect(refused).toBeInstanceOf(RangeError);
    expect(refused).not.toBeInstanceOf(BytesSyntaxError);
    expect(refused).toMatchObject({
      name: 'BytesConstraintError',
      constraint: 'MIN_LENGTH',
      count: 1,
    });
  });

  // Octets are decoded into an array the library makes, so a read that makes none decodes nothing.
  it.each(BYTES_ENCODINGS)('in %s, a count is refused with nothing decoded', (encoding) => {
    const count = 10;
    const text = formatOf(encoding).write(new Uint8Array(count));
    const admits = bytesFormat({ encoding: encoding, length: count });
    const refuses = [
      bytesFormat({ encoding: encoding, minLength: count + 1 }),
      bytesFormat({ encoding: encoding, maxLength: count - 1 }),
      bytesFormat({ encoding: encoding, length: count + 1 }),
    ];
    let made = 0;
    vi.stubGlobal(
      'Uint8Array',
      new Proxy(Uint8Array, {
        construct(target, args: ConstructorParameters<typeof Uint8Array>) {
          made++;
          return new target(...args);
        },
      }),
    );
    try {
      admits.read(text);
      expect(made).toBe(1);
      admits.tryRead(text);
      expect(made).toBe(2);
      for (const format of refuses) {
        expect(() => format.read(text)).toThrow(BytesConstraintError);
        expect(format.tryRead(text)).toBeUndefined();
        expect(format.isValid(text)).toBe(false);
        expect(outcome(() => format.read(text))).toMatch(/ of 10$/u);
      }
      expect(made).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a write judges the length of an array, and nothing in it, which it leaves as it is', () => {
    const all = bytesFormat({ encoding: 'BASE64', minLength: 2, maxLength: 4, length: 3 });
    const octets = Uint8Array.of(1, 2, 3, 4, 5);
    expect(refusedWrite(all, octets)).toBe('MAX_LENGTH');
    expect(refusedWrite(all, octets.subarray(1, 4))).toBeUndefined();
    expect(octets).toEqual(Uint8Array.of(1, 2, 3, 4, 5));
    expect(refusedWrite(all, new Uint8Array(1))).toBe('MIN_LENGTH');
    expect(refusedWrite(all, new Uint8Array(2))).toBe('LENGTH');
    expect(refusedWrite(all, new Uint8Array(3))).toBeUndefined();
    expect(refusedWrite(all, new Uint8Array(5))).toBe('MAX_LENGTH');
    expect(refusedWrite(all, new Uint8Array(8).subarray(2, 5))).toBeUndefined();
    expect(refusedWrite(bytesFormat({ encoding: 'BASE16' }), new Uint8Array(0))).toBeUndefined();
  });

  it.each(BYTES_ENCODINGS)(
    'in %s, the forms that do not throw agree with parse everywhere',
    (encoding) => {
      const random = seeded(BYTES_ENCODINGS.indexOf(encoding) + 100);
      const pool = [...characters(ALPHABET[encoding]), '=', '=', '$'];
      for (let n = 0; n < 300; n++) {
        const min = below(random, 6);
        const max = min + below(random, 6);
        const options: BytesFormatOptions = {
          ...(random() < 0.5 ? { minLength: min } : {}),
          ...(random() < 0.5 ? { maxLength: max } : {}),
          ...(below(random, 3) === 0 ? { length: min + below(random, max - min + 1) } : {}),
        };
        const format = bytesFormat({ encoding: encoding, ...options });
        for (let t = 0; t < 30; t++) {
          const length =
            below(random, 4) === 0 ? below(random, 20) : QUANTUM[encoding] * below(random, 5);
          const text = drawnText(random, length, pool);
          let parsed: Uint8Array | undefined;
          try {
            parsed = format.read(text);
          } catch (e) {
            if (!(e instanceof BytesSyntaxError) && !(e instanceof BytesConstraintError)) {
              throw e;
            }
          }
          const tried = format.tryRead(text);
          expect(format.isValid(text), text).toBe(parsed !== undefined);
          expect(tried === undefined ? undefined : hex(tried), text).toBe(
            parsed === undefined ? undefined : hex(parsed),
          );
          if (parsed !== undefined) {
            expect(refusedWrite(format, parsed)).toBeUndefined();
          }
        }
      }
    },
  );
});

describe('the format itself', () => {
  it('is frozen, and so are its options', () => {
    const format = bytesFormat({ encoding: 'BASE32', length: 2, minLength: 1, maxLength: 9 });
    expect(Object.isFrozen(format)).toBe(true);
    expect(Object.isFrozen(format.options)).toBe(true);
    expect(format.options).toEqual({
      encoding: 'BASE32',
      length: 2,
      minLength: 1,
      maxLength: 9,
      allowMissingPadding: false,
    });
    expect(() => {
      (format as { read: unknown }).read = () => new Uint8Array(0);
    }).toThrow(TypeError);
    expect(() => {
      (format.options as { maxLength: number }).maxLength = 1;
    }).toThrow(TypeError);
    expect(format.options.maxLength).toBe(9);
  });

  it('holds each option in force, its default where unset, and an exact length only where set', () => {
    expect(Object.keys(bytesFormat({ encoding: 'BASE16', maxLength: 4 }).options)).toEqual([
      'encoding',
      'minLength',
      'maxLength',
      'allowMissingPadding',
    ]);
    expect(Object.keys(bytesFormat({ length: 4 }).options)).toEqual([
      'encoding',
      'length',
      'minLength',
      'maxLength',
      'allowMissingPadding',
    ]);
    const unset = { length: undefined } as unknown as BytesFormatOptions;
    expect(bytesFormat({ encoding: 'BASE16', ...unset }).options).toEqual(
      bytesFormat({ encoding: 'BASE16' }).options,
    );
    const more = { length: 2, other: 'BASE64' } as BytesFormatOptions;
    expect(bytesFormat({ encoding: 'BASE16', ...more }).options).toEqual({
      encoding: 'BASE16',
      length: 2,
      ...UNSET,
      maxLength: 134_217_728,
    });
    expect(bytesFormat({ allowMissingPadding: true }).options.allowMissingPadding).toBe(true);
    expect(bytesFormat({ allowMissingPadding: false }).options.allowMissingPadding).toBe(false);
  });

  // ltr8-io/ltr8-bytes#58: beside an exact length and no maxLength, the most is 128 MiB.
  it('holds the most any option admits as its maxLength beside an exact length', () => {
    for (const options of [{ length: 10 }, { length: 10, minLength: 1 }]) {
      const format = bytesFormat(options);
      expect(format.options.maxLength).toBe(134_217_728);
      expect(format.options.minLength).toBe(options.minLength ?? 0);
    }
    expect(bytesFormat({ length: 10, maxLength: 20 }).options.maxLength).toBe(20);
  });

  it('made again of its options, reads and writes as the first', () => {
    const random = seeded(58);
    for (let n = 0; n < 500; n++) {
      const draw = (): number | undefined =>
        below(random, 3) === 0 ? undefined : below(random, 10);
      const length = draw();
      const minLength = draw();
      const maxLength = draw();
      const options: BytesFormatOptions = {
        encoding: BYTES_ENCODINGS[below(random, 4)] ?? 'BASE64',
        ...(length === undefined ? {} : { length }),
        ...(minLength === undefined ? {} : { minLength }),
        ...(maxLength === undefined ? {} : { maxLength }),
      };
      if (bytesOptionViolations(options).length > 0) continue;
      const format = bytesFormat(options);
      const again = bytesFormat({ ...format.options });
      expect(again.options).toEqual(format.options);
      for (let count = 0; count <= 12; count++) {
        const octets = new Uint8Array(count);
        expect(again.isWritable(octets)).toBe(format.isWritable(octets));
        const text = STANDARD_BYTES_FORMAT.write(octets);
        expect(outcome(() => again.read(text))).toBe(outcome(() => format.read(text)));
      }
    }
  });

  it('keeps nothing of the options it is given', () => {
    const options = { encoding: 'BASE16' as const, length: 1 };
    const one = bytesFormat(options);
    options.length = 2;
    const two = bytesFormat(options);
    expect(one.options.length).toBe(1);
    expect(two.options.length).toBe(2);
    expect(one.isValid('aa')).toBe(true);
    expect(two.isValid('aa')).toBe(false);
  });

  it('each of its functions may be called apart from it', () => {
    const {
      read,
      tryRead,
      readValue,
      tryReadValue,
      readString,
      tryReadString,
      isValid,
      write,
      writeParts,
      writeString,
      isWritable,
      isWritableParts,
      isWritableString,
    } = bytesFormat({ encoding: 'BASE16', length: 2 });
    expect(hex(read('aabb'))).toBe('aabb');
    expect(tryRead('aa')).toBeUndefined();
    expect(readValue('aabb', (octets) => octets.length)).toBe(2);
    expect(tryReadValue('aa', (octets) => octets.length)).toBeUndefined();
    expect(readString('AAbb')).toBe('AAbb');
    expect(tryReadString('aa')).toBeUndefined();
    expect(isValid('aabb')).toBe(true);
    expect(write(Uint8Array.of(0xaa, 0xbb))).toBe('aabb');
    expect(writeParts(Uint8Array.of(1, 0xaa, 0xbb, 2), 1, 3)).toBe('aabb');
    expect(writeString('AAbb')).toBe('AAbb');
    expect(isWritable(new Uint8Array(3))).toBe(false);
    expect(isWritableParts(new Uint8Array(3), 1, 3)).toBe(true);
    expect(isWritableString('aa')).toBe(false);
  });

  it('is shared: one read gives the same answer whoever calls it, and keeps nothing', () => {
    const format = bytesFormat({ encoding: 'BASE64', maxLength: 3 });
    const first = format.read('TWFu');
    first.fill(0);
    expect(hex(format.read('TWFu'))).toBe('4d616e');
    expect(() => format.read('TWFuTWFu')).toThrow(BytesConstraintError);
    expect(hex(format.read('TWFu'))).toBe('4d616e');
  });
});

describe('a range of a text', () => {
  const format = bytesFormat({ encoding: 'BASE64' });

  it('is read alone, and an index counts from the text’s start', () => {
    const text = '$$TWFu$$';
    expect(hex(format.read(text, 2, 6))).toBe('4d616e');
    expect(format.readString(text, 2, 6)).toBe('TWFu');
    expect(format.isValid(text, 2, 6)).toBe(true);
    expect(format.readValue(text, (octets, from, to) => [from, to], 2, 6)).toEqual([0, 3]);
    expect(outcome(() => format.read(text, 1, 5))).toBe('CHARACTER 1');
    expect(outcome(() => format.read('TWFuTW$=', 4, 8))).toBe('CHARACTER 6');
    expect(outcome(() => format.read('TWFuTWE', 4, 7))).toBe('LENGTH');
    expect(outcome(() => format.read('\u{1f600}TQ==x', 2, 6))).toBe('4d');
    expect(outcome(() => format.read('\u{1f600}TQ=x', 2, 6))).toBe('PADDING 4');
  });

  it('is judged by its own length and padding, and nothing outside it', () => {
    // Padding just past the range is not read as the range's own.
    expect(outcome(() => format.read('TQ==', 0, 3))).toBe('LENGTH');
    expect(outcome(() => format.read('TWE==', 0, 3))).toBe('LENGTH');
    expect(outcome(() => bytesFormat({ allowMissingPadding: true }).read('TQ=A=', 0, 3))).toBe(
      '4d',
    );
    expect(outcome(() => bytesFormat({ allowMissingPadding: true }).read('TQ===', 0, 3))).toBe(
      '4d',
    );
    expect(outcome(() => bytesFormat({ encoding: 'BASE32' }).read('==MY======', 2, 10))).toBe('66');
    expect(outcome(() => bytesFormat({ encoding: 'BASE16' }).read('=abcd', 1, 5))).toBe('abcd');
    // The bounds count the range's octets, by the range's padding.
    expect(outcome(() => bytesFormat({ length: 1 }).read('TQ==TQ==', 4, 8))).toBe('4d');
    expect(outcome(() => bytesFormat({ maxLength: 1 }).read('==TWFu==', 2, 6))).toBe(
      'MAX_LENGTH of 3',
    );
  });

  it('is the whole text where it is not given, and to the end where only its start is', () => {
    expect(hex(format.read('TWFu'))).toBe('4d616e');
    expect(hex(format.read('TWFuTQ==', 4))).toBe('4d');
    expect(hex(format.read('TWFu', undefined, 4))).toBe('4d616e');
    expect(hex(format.read('TWFu', 0, undefined))).toBe('4d616e');
    expect(format.readString('TWFuTQ==', 4)).toBe('TQ==');
    expect(format.isValid('', 0, 0)).toBe(true);
  });

  const notRanges: readonly (readonly [number | undefined, number | undefined])[] = [
    [-1, 4],
    [0, 5],
    [3, 2],
    [5, 5],
    [0.5, 4],
    [0, Number.NaN],
    [Number.POSITIVE_INFINITY, 4],
    [undefined, 5],
    [5, undefined],
  ];

  it.each(notRanges)('from %s to %s of four units is a RangeError to every read', (from, to) => {
    const refused = new RangeError(
      `the range from ${String(from ?? 0)} to ${String(to ?? 4)} is not within 4 units`,
    );
    const text = 'TWFu';
    expect(() => format.read(text, from, to)).toThrow(refused);
    expect(() => format.tryRead(text, from, to)).toThrow(refused);
    expect(() => format.readValue(text, () => 0, from, to)).toThrow(refused);
    expect(() => format.tryReadValue(text, () => 0, from, to)).toThrow(refused);
    expect(() => format.readString(text, from, to)).toThrow(refused);
    expect(() => format.tryReadString(text, from, to)).toThrow(refused);
    expect(() => format.isValid(text, from, to)).toThrow(refused);
  });

  it.each(notRanges)('from %s to %s of four octets is a RangeError to a write', (from, to) => {
    const octets = new Uint8Array(4);
    const start = from ?? 0;
    const end = to ?? 4;
    const refused = new RangeError(
      `the range from ${String(start)} to ${String(end)} is not within 4 units`,
    );
    expect(() => format.writeParts(octets, start, end)).toThrow(refused);
    expect(() => format.isWritableParts(octets, start, end)).toThrow(refused);
  });
});

describe('the value function', () => {
  const format = bytesFormat({ encoding: 'BASE16', maxLength: 3 });

  it('is handed a new array of exactly the octets, from 0 to its length, once', () => {
    const handed: unknown[][] = [];
    const answer = format.readValue('00ff', (octets, from, to) => {
      handed.push([hex(octets), from, to, octets.byteOffset, octets.buffer.byteLength]);
      return 'made';
    });
    expect(answer).toBe('made');
    expect(handed).toEqual([['00ff', 0, 2, 0, 2]]);
    expect(format.tryReadValue('00ff', (octets) => octets.length)).toBe(2);
  });

  it('is never called for a text refused', () => {
    const value = vi.fn(() => 1);
    expect(() => format.readValue('0g', value)).toThrow(BytesSyntaxError);
    expect(() => format.readValue('00112233', value)).toThrow(BytesConstraintError);
    expect(format.tryReadValue('0g', value)).toBeUndefined();
    expect(format.tryReadValue('00112233', value)).toBeUndefined();
    expect(value).not.toHaveBeenCalled();
  });

  it('answering null or undefined is a TypeError, and never a refusal', () => {
    for (const answer of [null, undefined]) {
      const refused = new TypeError('the value function answered no value');
      expect(() => format.readValue('00', () => answer)).toThrow(refused);
      expect(() => format.tryReadValue('00', () => answer)).toThrow(refused);
    }
    expect(format.readValue('00', () => 0)).toBe(0);
    expect(format.readValue('00', () => false)).toBe(false);
  });

  it('that is no function is a TypeError, before the text is read', () => {
    const refused = new TypeError('value must be a function');
    for (const value of [undefined, null, 'value', {}]) {
      expect(() => format.readValue('0g', value as never)).toThrow(refused);
      expect(() => format.tryReadValue('0g', value as never)).toThrow(refused);
    }
  });

  it('what it throws is the read’s', () => {
    const own = new Error('own');
    expect(() =>
      format.readValue('00', () => {
        throw own;
      }),
    ).toThrow(own);
  });
});

describe('options that admit no number of octets', () => {
  const named = ({ rule, option, other }: BytesOptionViolation): string =>
    other === undefined ? `${rule} ${option}` : `${rule} ${option} ${other}`;
  const refusals: readonly (readonly [BytesFormatOptions, string, string])[] = [
    [
      { minLength: -1 },
      'OUT_OF_RANGE minLength',
      'minLength is -1, and no number of octets is negative',
    ],
    [
      { maxLength: -1 },
      'OUT_OF_RANGE maxLength',
      'maxLength is -1, and no number of octets is negative',
    ],
    [{ length: -1 }, 'OUT_OF_RANGE length', 'length is -1, and no number of octets is negative'],
    [
      { minLength: 134_217_729 },
      'OUT_OF_RANGE minLength',
      'minLength is 134217729, and a format admits at most 134217728 octets',
    ],
    [
      { maxLength: 134_217_729 },
      'OUT_OF_RANGE maxLength',
      'maxLength is 134217729, and a format admits at most 134217728 octets',
    ],
    [
      { length: 2 ** 63 },
      'OUT_OF_RANGE length',
      'length is 9223372036854776000, and a format admits at most 134217728 octets',
    ],
    // The default is the most where none is given.
    [
      { minLength: 134_217_728 },
      'CONFLICT minLength maxLength',
      'minLength 134217728 is above maxLength 16777216, so the format would admit nothing',
    ],
    [
      { minLength: 16_777_217 },
      'CONFLICT minLength maxLength',
      'minLength 16777217 is above maxLength 16777216, so the format would admit nothing',
    ],
    [
      { minLength: 3, maxLength: 2 },
      'CONFLICT minLength maxLength',
      'minLength 3 is above maxLength 2, so the format would admit nothing',
    ],
    [
      { minLength: 3, length: 2 },
      'CONFLICT length minLength',
      'length 2 is below minLength 3, so the format would admit nothing',
    ],
    [
      { maxLength: 3, length: 4 },
      'CONFLICT length maxLength',
      'length 4 is above maxLength 3, so the format would admit nothing',
    ],
  ];

  it.each(refusals)('%j is refused, naming the option', (options, violation, message) => {
    expect(bytesOptionViolations(options).map(named)).toEqual([violation]);
    expect(bytesOptionViolations(options).map((found) => found.message)).toEqual([message]);
    for (const encoding of BYTES_ENCODINGS) {
      expect(() => bytesFormat({ encoding: encoding, ...options })).toThrow(
        new RangeError(message),
      );
    }
  });

  it('every violation is reported, in the order they are judged, and the first is thrown', () => {
    const options = { minLength: 5, maxLength: -2, length: -1 };
    expect(bytesOptionViolations(options)).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'maxLength',
        message: 'maxLength is -2, and no number of octets is negative',
      },
      {
        rule: 'CONFLICT',
        option: 'minLength',
        other: 'maxLength',
        message: 'minLength 5 is above maxLength -2, so the format would admit nothing',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'length',
        message: 'length is -1, and no number of octets is negative',
      },
      {
        rule: 'CONFLICT',
        option: 'length',
        other: 'minLength',
        message: 'length -1 is below minLength 5, so the format would admit nothing',
      },
      {
        rule: 'CONFLICT',
        option: 'length',
        other: 'maxLength',
        message: 'length -1 is above maxLength -2, so the format would admit nothing',
      },
    ]);
    expect(bytesOptionViolations(options).every((found) => Object.isFrozen(found))).toBe(true);
    expect(() => bytesFormat({ encoding: 'BASE64', ...options })).toThrow(
      new RangeError('maxLength is -2, and no number of octets is negative'),
    );
  });

  it('options that make a format have no violation', () => {
    expect(bytesOptionViolations()).toEqual([]);
    expect(bytesOptionViolations({})).toEqual([]);
    expect(bytesOptionViolations({ minLength: 2, maxLength: 2, length: 2 })).toEqual([]);
    expect(bytesOptionViolations({ minLength: 0, maxLength: 0, length: 0 })).toEqual([]);
    expect(bytesOptionViolations({ minLength: 16_777_216 })).toEqual([]);
    expect(bytesOptionViolations({ minLength: 2 ** 25, maxLength: 2 ** 25 })).toEqual([]);
    expect(bytesOptionViolations({ minLength: 2 ** 25, length: 2 ** 25 })).toEqual([]);
  });

  /**
   * Options drawn from -2 to 9, each set two times in three: the violations are those of the six
   * rules stated apart, in their order; no format is made exactly where there is one; and a
   * format that is made judges a count by the minimum, then the maximum, then the exact length.
   */
  it('are exactly those the six rules refuse, and a format judges in the stated order', () => {
    const random = seeded(1);
    const draw = (): number | undefined =>
      below(random, 3) === 0 ? undefined : below(random, 12) - 2;
    let made = 0;
    let refused = 0;
    for (let n = 0; n < 20_000; n++) {
      const length = draw();
      const minLength = draw();
      const maxLength = draw();
      const options: BytesFormatOptions = {
        ...(length === undefined ? {} : { length }),
        ...(minLength === undefined ? {} : { minLength }),
        ...(maxLength === undefined ? {} : { maxLength }),
      };
      const rules: string[] = [];
      if (minLength !== undefined && minLength < 0) rules.push('OUT_OF_RANGE minLength');
      if (maxLength !== undefined && maxLength < 0) rules.push('OUT_OF_RANGE maxLength');
      if (minLength !== undefined && maxLength !== undefined && minLength > maxLength) {
        rules.push('CONFLICT minLength maxLength');
      }
      if (length !== undefined && length < 0) rules.push('OUT_OF_RANGE length');
      if (length !== undefined && minLength !== undefined && length < minLength) {
        rules.push('CONFLICT length minLength');
      }
      if (length !== undefined && maxLength !== undefined && length > maxLength) {
        rules.push('CONFLICT length maxLength');
      }
      const found = bytesOptionViolations(options);
      const encoding = BYTES_ENCODINGS[below(random, 4)] ?? 'BASE64';
      const label = JSON.stringify(options);
      if (found.map(named).join() !== rules.join()) {
        expect.fail(`${label} is refused for ${JSON.stringify(found)}, not for ${rules.join()}`);
      }
      if (rules.length > 0) {
        let thrown: unknown;
        try {
          bytesFormat({ encoding: encoding, ...options });
        } catch (e) {
          thrown = e;
        }
        if (!(thrown instanceof RangeError) || thrown.message !== found[0]?.message) {
          expect.fail(`${label} makes a format, or is refused in other words`);
        }
        refused++;
        continue;
      }
      const format = bytesFormat({ encoding: encoding, ...options });
      made++;
      for (let count = 0; count <= 12; count++) {
        const expected =
          minLength !== undefined && count < minLength
            ? 'MIN_LENGTH'
            : maxLength !== undefined && count > maxLength
              ? 'MAX_LENGTH'
              : length !== undefined && count !== length
                ? 'LENGTH'
                : undefined;
        const octets = new Uint8Array(count);
        const written = outcome(() => {
          format.write(octets);
          return new Uint8Array(0);
        });
        if ((written === '' ? undefined : written.split(' ')[0]) !== expected) {
          expect.fail(`${label} writes ${String(count)} octets otherwise than ${String(expected)}`);
        }
        if (format.isWritable(octets) !== (expected === undefined)) {
          expect.fail(`${label} judges ${String(count)} octets otherwise than ${String(expected)}`);
        }
      }
    }
    expect(made + refused).toBe(20_000);
    expect(made).toBeGreaterThan(2_000);
    expect(refused).toBeGreaterThan(2_000);
  });

  // An array and a view of octets each have a `length`, which is not one given.
  const notOptions: readonly unknown[] = [
    null,
    32,
    'length',
    true,
    [],
    [1, 2],
    new Uint8Array(2),
    new DataView(new ArrayBuffer(2)),
  ];

  it.each(notOptions)('options that are %j are refused with a TypeError', (value) => {
    const refused = new TypeError('options must be an object');
    expect(() => bytesFormat(value as BytesFormatOptions)).toThrow(refused);
    expect(() => bytesOptionViolations(value as BytesFormatOptions)).toThrow(refused);
  });

  const notIntegers: readonly unknown[] = [1.5, Number.NaN, Infinity, -Infinity, '32', 32n, null];

  it.each(notIntegers)('an option that is %s is refused with a TypeError', (value) => {
    for (const option of ['length', 'minLength', 'maxLength']) {
      const options = { [option]: value } as BytesFormatOptions;
      const refused = new TypeError(`${option} must be an integer`);
      expect(() => bytesFormat({ encoding: 'BASE64', ...options })).toThrow(refused);
      expect(() => bytesOptionViolations(options)).toThrow(refused);
    }
  });
});

describe('allowMissingPadding among the options', () => {
  it('is an option of base64 and base64url alone', () => {
    for (const encoding of ['BASE32', 'BASE16'] as const) {
      const message = `allowMissingPadding is an option of base64 and base64url, and ${encoding.toLowerCase()} does not take it`;
      expect(bytesOptionViolations({ encoding, allowMissingPadding: true })).toEqual([
        { rule: 'CONFLICT', option: 'allowMissingPadding', other: 'encoding', message },
      ]);
      expect(() => bytesFormat({ encoding, allowMissingPadding: true })).toThrow(
        new RangeError(message),
      );
      // False is no departure from the standard, and makes the format of no option.
      expect(bytesFormat({ encoding, allowMissingPadding: false }).options).toEqual(
        bytesFormat({ encoding }).options,
      );
    }
    for (const encoding of ['BASE64', 'BASE64URL'] as const) {
      expect(bytesOptionViolations({ encoding, allowMissingPadding: true })).toEqual([]);
    }
  });

  it('is judged first, and the lengths after it', () => {
    const found = bytesOptionViolations({
      encoding: 'BASE16',
      allowMissingPadding: true,
      length: -1,
    });
    expect(found.map((violation) => violation.option)).toEqual(['allowMissingPadding', 'length']);
    expect(() =>
      bytesFormat({ encoding: 'BASE16', allowMissingPadding: true, length: -1 }),
    ).toThrow(/^allowMissingPadding/u);
  });

  const notBooleans: readonly unknown[] = [0, 1, 'true', null, {}];

  it.each(notBooleans)('that is %j is a TypeError', (value) => {
    const options = { allowMissingPadding: value } as BytesFormatOptions;
    const refused = new TypeError('allowMissingPadding must be a boolean');
    expect(() => bytesFormat(options)).toThrow(refused);
    expect(() => bytesOptionViolations(options)).toThrow(refused);
  });
});

describe('the refusals among the options', () => {
  const notRefusals: readonly unknown[] = [
    null,
    'throw',
    () => new Error('x'),
    { syntax: () => new Error('x') },
    { length: () => new Error('x') },
    { syntax: 'x', length: () => new Error('x') },
  ];

  it.each(notRefusals)('a refusal that is %j is a TypeError', (value) => {
    for (const name of ['readRefusal', 'writeRefusal'] as const) {
      const options = { [name]: value } as BytesFormatOptions;
      const refused = new TypeError(
        `${name} must be an object whose syntax and length are functions`,
      );
      expect(() => bytesFormat(options)).toThrow(refused);
      expect(() => bytesOptionViolations(options)).toThrow(refused);
    }
  });

  it('are not held among the options as the format holds them', () => {
    const own = { syntax: () => new Error('x'), length: () => new Error('x') };
    const format = bytesFormat({ readRefusal: own, writeRefusal: own });
    expect(Object.keys(format.options)).not.toContain('readRefusal');
    expect(Object.keys(format.options)).not.toContain('writeRefusal');
  });
});

describe('a format rebuilt from its options', () => {
  it('holds every option but the refusals, and refuses as the first with the library errors', () => {
    const mine = (): Error => new Error('mine');
    const format = bytesFormat({
      encoding: 'BASE16',
      length: 2,
      readRefusal: { syntax: mine, length: mine },
      writeRefusal: { syntax: mine, length: mine },
    });
    expect(Object.keys(format.options).sort()).toEqual(
      ['allowMissingPadding', 'encoding', 'length', 'maxLength', 'minLength'].sort(),
    );
    const rebuilt = bytesFormat(format.options);
    expect(rebuilt.options).toEqual(format.options);
    expect(rebuilt.read('4d61')).toEqual(format.read('4d61'));
    expect(rebuilt.write(Uint8Array.of(77, 97))).toBe(format.write(Uint8Array.of(77, 97)));
    expect(() => format.read('4g61')).toThrow('mine');
    expect(() => rebuilt.read('4g61')).toThrow(BytesSyntaxError);
    expect(() => format.read('4d')).toThrow('mine');
    expect(() => rebuilt.read('4d')).toThrow(BytesConstraintError);
    expect(() => rebuilt.write(Uint8Array.of(77))).toThrow(BytesConstraintError);
    expect(() => rebuilt.writeString('4g61')).toThrow(BytesSyntaxError);
    const again = bytesFormat({ ...format.options, readRefusal: { syntax: mine, length: mine } });
    expect(() => again.read('4g61')).toThrow('mine');
  });
});
