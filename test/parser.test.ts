import { describe, expect, it, vi } from 'vitest';
import {
  BYTES_ENCODINGS,
  BytesConstraintError,
  bytesOptionViolations,
  bytesParser,
  BytesSyntaxError,
  bytesText,
  parseBytes,
  tryParseBytes,
  type BytesConstraint,
  type BytesOptionViolation,
  type BytesParser,
  type BytesParserOptions,
} from '../src/index.js';
import {
  ALPHABET,
  below,
  characters,
  drawnText,
  hex,
  outcome,
  QUANTUM,
  seeded,
} from './support.js';

/**
 * A parser's options: what each admits and refuses, the order they are judged in, and the
 * options no parser is made of.
 */
function judged(
  parser: BytesParser,
  text: string,
  expected: BytesConstraint | undefined,
  count: number,
): void {
  if (expected === undefined) {
    expect(parser.parse(text), text).toHaveLength(count);
    expect(parser.isValid(text), text).toBe(true);
    expect(parser.tryParse(text), text).toHaveLength(count);
    expect(parser.violation(new Uint8Array(count)), text).toBeUndefined();
    return;
  }
  expect(
    outcome(() => parser.parse(text)),
    text,
  ).toBe(`${expected} of ${String(count)}`);
  expect(parser.isValid(text), text).toBe(false);
  expect(parser.tryParse(text), text).toBeUndefined();
  expect(parser.violation(new Uint8Array(count)), text).toBe(expected);
}

describe('a parser with no option set', () => {
  it.each(BYTES_ENCODINGS)('in %s, reads as the functions of its encoding do', (encoding) => {
    const parser = bytesParser(encoding);
    expect(parser.encoding).toBe(encoding);
    expect(parser.options).toEqual({ maxLength: 16_777_216 });
    expect(bytesParser(encoding, {}).options).toEqual({ maxLength: 16_777_216 });
    const random = seeded(BYTES_ENCODINGS.indexOf(encoding) + 1);
    const pool = [...characters(ALPHABET[encoding]), '=', '$'];
    for (let n = 0; n < 2_000; n++) {
      const text = drawnText(random, QUANTUM[encoding] * below(random, 4), pool);
      const read = tryParseBytes(text, encoding);
      expect(parser.isValid(text), text).toBe(read !== undefined);
      expect(
        outcome(() => parser.parse(text)),
        text,
      ).toBe(outcome(() => parseBytes(text, encoding)));
      expect(parser.violation(read ?? new Uint8Array(0))).toBeUndefined();
    }
  });
});

describe('the options of a parser', () => {
  it('each admits its counts and refuses the rest', () => {
    const exact = bytesParser('BASE16', { length: 2 });
    const atLeast = bytesParser('BASE16', { minLength: 2 });
    const atMost = bytesParser('BASE16', { maxLength: 2 });
    ['', 'aa', 'aabb', 'aabbcc'].forEach((text, count) => {
      judged(exact, text, count === 2 ? undefined : 'LENGTH', count);
      judged(atLeast, text, count >= 2 ? undefined : 'MIN_LENGTH', count);
      judged(atMost, text, count <= 2 ? undefined : 'MAX_LENGTH', count);
    });
  });

  it('count octets, never characters', () => {
    judged(bytesParser('BASE64', { length: 3 }), 'TWFu', undefined, 3);
    judged(bytesParser('BASE64', { length: 4 }), 'TWFu', 'LENGTH', 3);
    judged(bytesParser('BASE64', { length: 1 }), 'TQ==', undefined, 1);
    judged(bytesParser('BASE64', { length: 2 }), 'TWE=', undefined, 2);
    judged(bytesParser('BASE64URL', { length: 2 }), '-_8=', undefined, 2);
    judged(bytesParser('BASE32', { length: 1 }), 'MY======', undefined, 1);
    judged(bytesParser('BASE32', { length: 2 }), 'MZXQ====', undefined, 2);
    judged(bytesParser('BASE32', { length: 3 }), 'MZXW6===', undefined, 3);
    judged(bytesParser('BASE32', { length: 4 }), 'MZXW6YQ=', undefined, 4);
    judged(bytesParser('BASE32', { length: 5 }), 'MZXW6YTB', undefined, 5);
    judged(bytesParser('BASE32', { length: 8 }), 'MZXW6YTB', 'LENGTH', 5);
    judged(bytesParser('BASE16', { length: 4 }), 'aabb', 'LENGTH', 2);
  });

  it('zero is an option', () => {
    judged(bytesParser('BASE64', { length: 0 }), '', undefined, 0);
    judged(bytesParser('BASE64', { length: 0 }), 'TQ==', 'LENGTH', 1);
    judged(bytesParser('BASE64', { maxLength: 0 }), 'TQ==', 'MAX_LENGTH', 1);
    judged(bytesParser('BASE64', { minLength: 0 }), '', undefined, 0);
    expect(bytesParser('BASE64', { length: 0 }).options).toEqual({ length: 0 });
    expect(bytesParser('BASE64', { length: -0 }).options).toEqual({ length: 0 });
  });

  it('are each taken to 128 MiB, and a length past 16 MiB needs no other', () => {
    judged(bytesParser('BASE64', { maxLength: 134_217_728 }), 'TWFu', undefined, 3);
    judged(
      bytesParser('BASE64', { minLength: 134_217_728, maxLength: 134_217_728 }),
      'TWFu',
      'MIN_LENGTH',
      3,
    );
    judged(bytesParser('BASE64', { length: 134_217_728 }), 'TWFu', 'LENGTH', 3);
    expect(bytesParser('BASE64', { length: 134_217_728 }).options).toEqual({ length: 134_217_728 });
    judged(bytesParser('BASE64', { minLength: 16_777_216 }), 'TWFu', 'MIN_LENGTH', 3);
  });

  /** A count outside both bounds and not the exact length is refused by the bound. */
  it('the bounds are judged before the exact length', () => {
    const all = bytesParser('BASE16', { minLength: 2, maxLength: 4, length: 3 });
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
        const parser = bytesParser(encoding, options);
        expect(
          outcome(() => parser.parse(text)),
          said,
        ).toBe(reason);
      }
      judged(bytesParser(encoding, { length: count + 1 }), text, 'LENGTH', count);
      judged(bytesParser(encoding, { minLength: count + 1 }), text, 'MIN_LENGTH', count);
      if (count > 0) {
        judged(bytesParser(encoding, { maxLength: count - 1 }), text, 'MAX_LENGTH', count);
      }
    }
  });

  it('a refusal is a RangeError that carries the count and names the option', () => {
    let refused: unknown;
    try {
      bytesParser('BASE32', { minLength: 2 }).parse('MY======');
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
    const text = bytesText(new Uint8Array(count), encoding);
    const admits = bytesParser(encoding, { length: count });
    const refuses = [
      bytesParser(encoding, { minLength: count + 1 }),
      bytesParser(encoding, { maxLength: count - 1 }),
      bytesParser(encoding, { length: count + 1 }),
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
      admits.parse(text);
      expect(made).toBe(1);
      admits.tryParse(text);
      expect(made).toBe(2);
      for (const parser of refuses) {
        expect(() => parser.parse(text)).toThrow(BytesConstraintError);
        expect(parser.tryParse(text)).toBeUndefined();
        expect(parser.isValid(text)).toBe(false);
        expect(parser.refusal(text)).toMatchObject({ count });
      }
      expect(made).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('violation judges the length of an array, and nothing in it, which it leaves as it is', () => {
    const all = bytesParser('BASE64', { minLength: 2, maxLength: 4, length: 3 });
    const octets = Uint8Array.of(1, 2, 3, 4, 5);
    expect(all.violation(octets)).toBe('MAX_LENGTH');
    expect(all.violation(octets.subarray(1, 4))).toBeUndefined();
    expect(octets).toEqual(Uint8Array.of(1, 2, 3, 4, 5));
    expect(all.violation(new Uint8Array(1))).toBe('MIN_LENGTH');
    expect(all.violation(new Uint8Array(2))).toBe('LENGTH');
    expect(all.violation(new Uint8Array(3))).toBeUndefined();
    expect(all.violation(new Uint8Array(5))).toBe('MAX_LENGTH');
    expect(all.violation(new Uint8Array(8).subarray(2, 5))).toBeUndefined();
    expect(bytesParser('BASE16').violation(new Uint8Array(0))).toBeUndefined();
  });

  it.each(BYTES_ENCODINGS)(
    'in %s, the forms that do not throw agree with parse everywhere',
    (encoding) => {
      const random = seeded(BYTES_ENCODINGS.indexOf(encoding) + 100);
      const pool = [...characters(ALPHABET[encoding]), '=', '=', '$'];
      for (let n = 0; n < 300; n++) {
        const min = below(random, 6);
        const max = min + below(random, 6);
        const options: BytesParserOptions = {
          ...(random() < 0.5 ? { minLength: min } : {}),
          ...(random() < 0.5 ? { maxLength: max } : {}),
          ...(below(random, 3) === 0 ? { length: min + below(random, max - min + 1) } : {}),
        };
        const parser = bytesParser(encoding, options);
        for (let t = 0; t < 30; t++) {
          const length =
            below(random, 4) === 0 ? below(random, 20) : QUANTUM[encoding] * below(random, 5);
          const text = drawnText(random, length, pool);
          let parsed: Uint8Array | undefined;
          try {
            parsed = parser.parse(text);
          } catch (e) {
            if (!(e instanceof BytesSyntaxError) && !(e instanceof BytesConstraintError)) {
              throw e;
            }
          }
          const tried = parser.tryParse(text);
          expect(parser.isValid(text), text).toBe(parsed !== undefined);
          expect(tried === undefined ? undefined : hex(tried), text).toBe(
            parsed === undefined ? undefined : hex(parsed),
          );
          if (parsed !== undefined) {
            expect(parser.violation(parsed)).toBeUndefined();
          }
        }
      }
    },
  );
});

describe('the parser itself', () => {
  it('is frozen, and so are its options', () => {
    const parser = bytesParser('BASE32', { length: 2, minLength: 1, maxLength: 9 });
    expect(Object.isFrozen(parser)).toBe(true);
    expect(Object.isFrozen(parser.options)).toBe(true);
    expect(parser.options).toEqual({ length: 2, minLength: 1, maxLength: 9 });
    expect(parser.encoding).toBe('BASE32');
  });

  it('holds only the options that were set, and the most it admits by default', () => {
    expect(Object.keys(bytesParser('BASE16', { maxLength: 4 }).options)).toEqual(['maxLength']);
    const unset = { length: undefined } as unknown as BytesParserOptions;
    expect(bytesParser('BASE16', unset).options).toEqual(bytesParser('BASE16').options);
    const more = { length: 2, encoding: 'BASE64' } as BytesParserOptions;
    expect(bytesParser('BASE16', more).options).toEqual({ length: 2 });
  });

  it('keeps nothing of the options it is given', () => {
    const options = { length: 1 };
    const one = bytesParser('BASE16', options);
    options.length = 2;
    const two = bytesParser('BASE16', options);
    expect(one.options).toEqual({ length: 1 });
    expect(two.options).toEqual({ length: 2 });
    expect(one.isValid('aa')).toBe(true);
    expect(two.isValid('aa')).toBe(false);
  });

  it('each of its functions may be called apart from it', () => {
    const { parse, tryParse, isValid, violation } = bytesParser('BASE16', { length: 2 });
    expect(hex(parse('aabb'))).toBe('aabb');
    expect(tryParse('aa')).toBeUndefined();
    expect(isValid('aabb')).toBe(true);
    expect(violation(new Uint8Array(3))).toBe('LENGTH');
  });
});

describe('options that admit no number of octets', () => {
  const named = ({ rule, option, other }: BytesOptionViolation): string =>
    other === undefined ? `${rule} ${option}` : `${rule} ${option} ${other}`;
  const refusals: readonly (readonly [BytesParserOptions, string, string])[] = [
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
      'minLength is 134217729, and a parser admits at most 134217728 octets',
    ],
    [
      { maxLength: 134_217_729 },
      'OUT_OF_RANGE maxLength',
      'maxLength is 134217729, and a parser admits at most 134217728 octets',
    ],
    [
      { length: 2 ** 63 },
      'OUT_OF_RANGE length',
      'length is 9223372036854776000, and a parser admits at most 134217728 octets',
    ],
    // The default is the most where none is given.
    [
      { minLength: 16_777_217 },
      'CONFLICT minLength maxLength',
      'minLength 16777217 is above maxLength 16777216, so the parser would admit nothing',
    ],
    [
      { minLength: 3, maxLength: 2 },
      'CONFLICT minLength maxLength',
      'minLength 3 is above maxLength 2, so the parser would admit nothing',
    ],
    [
      { minLength: 3, length: 2 },
      'CONFLICT length minLength',
      'length 2 is below minLength 3, so the parser would admit nothing',
    ],
    [
      { maxLength: 3, length: 4 },
      'CONFLICT length maxLength',
      'length 4 is above maxLength 3, so the parser would admit nothing',
    ],
  ];

  it.each(refusals)('%j is refused, naming the option', (options, violation, message) => {
    expect(bytesOptionViolations(options).map(named)).toEqual([violation]);
    expect(bytesOptionViolations(options).map((found) => found.message)).toEqual([message]);
    for (const encoding of BYTES_ENCODINGS) {
      expect(() => bytesParser(encoding, options)).toThrow(new RangeError(message));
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
        message: 'minLength 5 is above maxLength -2, so the parser would admit nothing',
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
        message: 'length -1 is below minLength 5, so the parser would admit nothing',
      },
      {
        rule: 'CONFLICT',
        option: 'length',
        other: 'maxLength',
        message: 'length -1 is above maxLength -2, so the parser would admit nothing',
      },
    ]);
    expect(bytesOptionViolations(options).every((found) => Object.isFrozen(found))).toBe(true);
    expect(() => bytesParser('BASE64', options)).toThrow(
      new RangeError('maxLength is -2, and no number of octets is negative'),
    );
  });

  it('options that make a parser have no violation', () => {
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
   * rules stated apart, in their order; no parser is made exactly where there is one; and a
   * parser that is made judges a count by the minimum, then the maximum, then the exact length.
   */
  it('are exactly those the six rules refuse, and a parser judges in the stated order', () => {
    const random = seeded(1);
    const draw = (): number | undefined =>
      below(random, 3) === 0 ? undefined : below(random, 12) - 2;
    let made = 0;
    let refused = 0;
    for (let n = 0; n < 20_000; n++) {
      const length = draw();
      const minLength = draw();
      const maxLength = draw();
      const options: BytesParserOptions = {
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
          bytesParser(encoding, options);
        } catch (e) {
          thrown = e;
        }
        if (!(thrown instanceof RangeError) || thrown.message !== found[0]?.message) {
          expect.fail(`${label} makes a parser, or is refused in other words`);
        }
        refused++;
        continue;
      }
      const parser = bytesParser(encoding, options);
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
        if (parser.violation(new Uint8Array(count)) !== expected) {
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
    expect(() => bytesParser('BASE64', value as BytesParserOptions)).toThrow(refused);
    expect(() => bytesOptionViolations(value as BytesParserOptions)).toThrow(refused);
  });

  const notIntegers: readonly unknown[] = [1.5, Number.NaN, Infinity, -Infinity, '32', 32n, null];

  it.each(notIntegers)('an option that is %s is refused with a TypeError', (value) => {
    for (const option of ['length', 'minLength', 'maxLength']) {
      const options = { [option]: value } as BytesParserOptions;
      const refused = new TypeError(`${option} must be an integer`);
      expect(() => bytesParser('BASE64', options)).toThrow(refused);
      expect(() => bytesOptionViolations(options)).toThrow(refused);
    }
  });
});
