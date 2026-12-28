import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  BYTES_READ_REFUSAL,
  BYTES_WRITE_REFUSAL,
  BytesConstraintError,
  bytesFormat,
  BytesSyntaxError,
  type BytesFormat,
  type BytesFormatOptions,
  type BytesReadRefusal,
  type BytesWriteRefusal,
} from '../src/index.js';
import { ALPHABET, below, characters, drawnText, POOL, seeded, shown } from './support.js';

/**
 * A caller's own refusal: each method is handed what the read or the write was given and the
 * format that refused, then why, and the error it answers is thrown. The library's own answer
 * what they are handed as the errors of a format given none.
 */

/** What a refusal was handed, as a caller's refusal records it. */
class Handed extends Error {
  constructor(readonly args: readonly unknown[]) {
    super('handed');
  }
}

/** Rethrows what `run` threw that is no error of the library and no record. */
function rethrown(error: unknown): never {
  throw error instanceof Error ? error : new Error(String(error));
}

const RECORD_READ: BytesReadRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
};

const RECORD_WRITE: BytesWriteRefusal = {
  syntax: (...args) => new Handed(['syntax', ...args]),
  length: (...args) => new Handed(['length', ...args]),
};

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (e) {
    return e;
  }
  return undefined;
}

/** The arguments a recording refusal was handed by `run`, or `undefined` where it was not called. */
function handed(run: () => unknown): readonly unknown[] | undefined {
  const error = thrown(run);
  if (error === undefined) return undefined;
  if (!(error instanceof Handed)) return rethrown(error);
  return error.args;
}

/** The arguments a library's error states, laid out as a recording refusal is handed them. */
function stated(error: unknown, ...before: unknown[]): readonly unknown[] | undefined {
  if (error === undefined) return undefined;
  if (error instanceof BytesSyntaxError) {
    return ['syntax', ...before, error.reason, error.index];
  }
  if (error instanceof BytesConstraintError) {
    return ['length', ...before, error.constraint, error.count, error.bound];
  }
  return rethrown(error);
}

/** Texts near each encoding's own: mostly its alphabet and padding, with what is not of it. */
function texts(seed: number, count: number): string[] {
  const random = seeded(seed);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const encoding = BYTES_ENCODINGS[below(random, BYTES_ENCODINGS.length)] ?? 'BASE64';
    const pool = below(random, 3) === 0 ? POOL : [...characters(ALPHABET[encoding]), '=', '='];
    out.push(drawnText(random, below(random, 18), pool));
  }
  return out;
}

const OPTIONS: readonly BytesFormatOptions[] = BYTES_ENCODINGS.flatMap((encoding) => [
  { encoding },
  { encoding, minLength: 2 },
  { encoding, maxLength: 3 },
  { encoding, length: 4 },
  { encoding, minLength: 1, maxLength: 5, length: 3 },
  ...(encoding === 'BASE64' || encoding === 'BASE64URL'
    ? [{ encoding, allowMissingPadding: true, maxLength: 4 }]
    : []),
]);

describe("a read's refusal", () => {
  it(
    'is handed the very text, the range and the format, then what the error states',
    { timeout: 60_000 },
    () => {
      for (const options of OPTIONS) {
        const library = bytesFormat(options);
        const caller = bytesFormat({ ...options, readRefusal: RECORD_READ });
        for (const text of texts(2, 300)) {
          const named = `${JSON.stringify(options)} ${shown(text)}`;
          const expected = stated(
            thrown(() => library.read(text)),
            text,
            0,
            text.length,
            caller,
          );
          expect(
            handed(() => caller.read(text)),
            named,
          ).toEqual(expected);
          expect(
            handed(() => caller.readString(text)),
            named,
          ).toEqual(expected);
          expect(
            handed(() => caller.readValue(text, () => 0)),
            named,
          ).toEqual(expected);
          const larger = `$${text}$`;
          const ranged = stated(
            thrown(() => library.read(larger, 1, 1 + text.length)),
            larger,
            1,
            1 + text.length,
            caller,
          );
          expect(
            handed(() => caller.read(larger, 1, 1 + text.length)),
            named,
          ).toEqual(ranged);
        }
      }
    },
  );

  // A string is a value, so the same text and an equal one are one: what is held is that the
  // refusal is handed the whole text and not the range's.
  it('is handed the text it was given, and not the range of it', () => {
    const text = 'TW$=';
    let given: unknown;
    const format = bytesFormat({
      readRefusal: {
        ...BYTES_READ_REFUSAL,
        syntax: (t) => {
          given = t;
          return new Error('mine');
        },
      },
    });
    expect(() => format.read(text)).toThrow('mine');
    expect(given).toBe(text);
    expect(() => format.read(`AA${text}AA`, 2, 6)).toThrow('mine');
    expect(given).toBe(`AA${text}AA`);
  });

  it('is handed the format that refused, from which its options are read', () => {
    let given: BytesFormat | undefined;
    const format: BytesFormat = bytesFormat({
      encoding: 'BASE16',
      maxLength: 1,
      readRefusal: {
        ...BYTES_READ_REFUSAL,
        length: (_text, _from, _to, refusing, constraint, count, bound) => {
          given = refusing;
          return new RangeError(`${constraint} ${String(count)} ${String(bound)}`);
        },
      },
    });
    expect(() => format.read('0011')).toThrow('MAX_LENGTH 2 1');
    expect(given).toBe(format);
    expect(given?.options.maxLength).toBe(1);
  });

  it('answers what is thrown, whatever it is, and is called by no quiet read or check', () => {
    let calls = 0;
    const own = new TypeError('own');
    const format = bytesFormat({
      readRefusal: {
        syntax: () => {
          calls++;
          return own;
        },
        length: () => {
          calls++;
          return own;
        },
      },
    });
    expect(() => format.read('TW$=')).toThrow(own);
    expect(calls).toBe(1);
    expect(format.tryRead('TW$=')).toBeUndefined();
    expect(format.tryReadString('TW$=')).toBeUndefined();
    expect(format.tryReadValue('TW$=', () => 0)).toBeUndefined();
    expect(format.isValid('TW$=')).toBe(false);
    expect(format.isWritableString('TW$=')).toBe(false);
    expect(calls).toBe(1);
  });

  it('names no index for LENGTH, and one in UTF-16 units of the text otherwise', () => {
    const format = bytesFormat({ encoding: 'BASE32', readRefusal: RECORD_READ });
    const text = '\u{1f600}AAAAA==';
    expect(handed(() => format.read(text))).toEqual(['syntax', text, 0, 9, format, 'PADDING', 7]);
    expect(handed(() => format.read('MY='))).toEqual([
      'syntax',
      'MY=',
      0,
      3,
      format,
      'LENGTH',
      undefined,
    ]);
  });

  it('is the library’s by default, whose errors state what it is handed', () => {
    const format = bytesFormat({ encoding: 'BASE16', minLength: 3 });
    const made = BYTES_READ_REFUSAL.length('00ff', 0, 4, format, 'MIN_LENGTH', 2, 3);
    expect(made).toBeInstanceOf(BytesConstraintError);
    expect(made).toMatchObject({ constraint: 'MIN_LENGTH', count: 2, bound: 3 });
    expect(thrown(() => format.read('00ff'))).toEqual(made);
    const syntax = BYTES_READ_REFUSAL.syntax('$0g$', 1, 3, format, 'CHARACTER', 2);
    expect(syntax).toMatchObject({ reason: 'CHARACTER', index: 2 });
    expect(Object.isFrozen(BYTES_READ_REFUSAL)).toBe(true);
  });
});

describe("a write's refusal", () => {
  it(
    'of a text is handed the caller’s text and the format, then what the read states',
    { timeout: 60_000 },
    () => {
      for (const options of OPTIONS) {
        const library = bytesFormat(options);
        const caller = bytesFormat({ ...options, writeRefusal: RECORD_WRITE });
        for (const text of texts(3, 300)) {
          const named = `${JSON.stringify(options)} ${shown(text)}`;
          const error = thrown(() => library.read(text));
          const expected =
            error instanceof BytesConstraintError
              ? ['length', caller, error.constraint, error.count, error.bound]
              : stated(error, text, caller);
          expect(
            handed(() => caller.writeString(text)),
            named,
          ).toEqual(expected);
          expect(caller.isWritableString(text), named).toBe(error === undefined);
        }
      }
    },
  );

  it('of octets is handed the format, the bound broken and the figures, and nothing of them', () => {
    const format = bytesFormat({
      encoding: 'BASE64',
      minLength: 2,
      maxLength: 4,
      length: 3,
      writeRefusal: RECORD_WRITE,
    });
    const at = (count: number): readonly unknown[] | undefined =>
      handed(() => format.write(new Uint8Array(count)));
    expect(at(1)).toEqual(['length', format, 'MIN_LENGTH', 1, 2]);
    expect(at(2)).toEqual(['length', format, 'LENGTH', 2, 3]);
    expect(at(3)).toBeUndefined();
    expect(at(5)).toEqual(['length', format, 'MAX_LENGTH', 5, 4]);
    expect(handed(() => format.writeParts(new Uint8Array(9), 2, 7))).toEqual([
      'length',
      format,
      'MAX_LENGTH',
      5,
      4,
    ]);
  });

  it('is called by no check', () => {
    let calls = 0;
    const counting: BytesWriteRefusal = {
      syntax: () => {
        calls++;
        return new Error('x');
      },
      length: () => {
        calls++;
        return new Error('x');
      },
    };
    const format = bytesFormat({ maxLength: 1, writeRefusal: counting });
    expect(format.isWritable(new Uint8Array(2))).toBe(false);
    expect(format.isWritableParts(new Uint8Array(2), 0, 2)).toBe(false);
    expect(format.isWritableString('TW$=')).toBe(false);
    expect(calls).toBe(0);
    expect(() => format.write(new Uint8Array(2))).toThrow('x');
    expect(calls).toBe(1);
  });

  it('is the library’s by default, whose errors state what it is handed', () => {
    const format = bytesFormat({ maxLength: 1 });
    const made = BYTES_WRITE_REFUSAL.length(format, 'MAX_LENGTH', 2, 1);
    expect(made).toBeInstanceOf(BytesConstraintError);
    expect(thrown(() => format.write(new Uint8Array(2)))).toEqual(made);
    expect(made.message).toBe('2 octets are more than maxLength 1');
    const wider = bytesFormat({ maxLength: 2 });
    const syntax = BYTES_WRITE_REFUSAL.syntax('TW$=', wider, 'CHARACTER', 2);
    expect(syntax).toBeInstanceOf(BytesSyntaxError);
    expect(thrown(() => wider.writeString('TW$='))).toEqual(syntax);
    expect(thrown(() => format.writeString('TW$='))).toEqual(
      BYTES_WRITE_REFUSAL.length(format, 'MAX_LENGTH', 2, 1),
    );
    expect(Object.isFrozen(BYTES_WRITE_REFUSAL)).toBe(true);
  });

  it('may be spread, a caller refusing one kind its own way and the other as the library does', () => {
    const format = bytesFormat({
      maxLength: 3,
      writeRefusal: { ...BYTES_WRITE_REFUSAL, syntax: () => new Error('mine') },
    });
    expect(() => format.writeString('TW$=')).toThrow('mine');
    expect(() => format.write(new Uint8Array(4))).toThrow(BytesConstraintError);
  });
});
