import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  BYTES_READ_REFUSAL,
  BYTES_WRITE_REFUSAL,
  BytesConstraintError,
  bytesFormat,
  STANDARD_BYTES_FORMAT,
  type BytesFormat,
  type BytesReadRefusal,
} from '../src/index.js';
import { drawnOctets, formatOf, hex, QUANTUM, referenceText, seeded } from './support.js';

/**
 * Octets written and read back to themselves, in the case and with the padding each encoding
 * writes, and the arrays each side keeps to itself.
 */
describe('octets written as text', () => {
  it.each(BYTES_ENCODINGS)('in %s, every length to 64 reads back to its octets', (encoding) => {
    const random = seeded(BYTES_ENCODINGS.indexOf(encoding));
    for (let count = 0; count <= 64; count++) {
      for (let n = 0; n < 40; n++) {
        const octets = drawnOctets(random, count);
        const text = formatOf(encoding).write(octets);
        expect(text.length % QUANTUM[encoding]).toBe(0);
        expect(text).toBe(referenceText(octets, encoding));
        expect(hex(formatOf(encoding).read(text))).toBe(hex(octets));
        expect(hex(formatOf(encoding).readValue(text, (o, f, t) => o.subarray(f, t)))).toBe(
          hex(octets),
        );
        expect(formatOf(encoding).readString(text)).toBe(text);
        expect(formatOf(encoding).isValid(text)).toBe(true);
      }
    }
  });

  it.each(BYTES_ENCODINGS)('in %s, each single octet is written as the RFC lays it', (encoding) => {
    for (let octet = 0; octet < 256; octet++) {
      const text = formatOf(encoding).write(Uint8Array.of(octet));
      expect(text).toBe(referenceText(Uint8Array.of(octet), encoding));
      expect(Array.from(formatOf(encoding).read(text))).toEqual([octet]);
    }
  });

  /** A long text is written in pieces: the lengths either side of each place two pieces meet. */
  it.each(BYTES_ENCODINGS)('in %s, octets by the thousand read back to themselves', (encoding) => {
    const random = seeded(97);
    for (const count of [5_999, 6_000, 6_001, 6_002, 6_004, 11_999, 12_000, 12_003, 40_007]) {
      const octets = drawnOctets(random, count);
      const text = formatOf(encoding).write(octets);
      expect(text === referenceText(octets, encoding)).toBe(true);
      expect(hex(formatOf(encoding).read(text)) === hex(octets)).toBe(true);
    }
  });

  it('base32 and base16 are written in their own case', () => {
    const octets = Uint8Array.of(0xde, 0xad, 0xbe, 0xef);
    expect(formatOf('BASE16').write(octets)).toBe('deadbeef');
    expect(formatOf('BASE32').write(octets)).toBe('32W353Y=');
    expect(formatOf('BASE64').write(octets)).toBe('3q2+7w==');
    expect(formatOf('BASE64URL').write(octets)).toBe('3q2-7w==');
  });

  it('base16 is read in either case, mixed included', () => {
    expect(hex(formatOf('BASE16').read('DEADBEEF'))).toBe('deadbeef');
    expect(hex(formatOf('BASE16').read('DeAdBeEf'))).toBe('deadbeef');
    expect(hex(formatOf('BASE16').read('0123456789abcdefABCDEF'))).toBe('0123456789abcdefabcdef');
  });

  /** A reader may refuse bits beyond the last whole octet; this one reads and drops them. */
  it('trailing bits that are not zero are read and dropped, and written back as zero', () => {
    expect(Array.from(formatOf('BASE64').read('TR=='))).toEqual([0x4d]);
    expect(formatOf('BASE64').write(formatOf('BASE64').read('TR=='))).toBe('TQ==');
    expect(Array.from(formatOf('BASE64').read('TWF='))).toEqual([0x4d, 0x61]);
    expect(Array.from(formatOf('BASE64URL').read('TR=='))).toEqual([0x4d]);
    expect(Array.from(formatOf('BASE32').read('MZ======'))).toEqual([0x66]);
    expect(formatOf('BASE32').write(formatOf('BASE32').read('MZ======'))).toBe('MY======');
  });

  it('the empty text is no octets, and no octets are the empty text', () => {
    for (const encoding of BYTES_ENCODINGS) {
      expect(formatOf(encoding).read('')).toEqual(new Uint8Array(0));
      expect(formatOf(encoding).write(new Uint8Array(0))).toBe('');
      expect(formatOf(encoding).isValid('')).toBe(true);
    }
  });
});

describe('the arrays of a read and of a write', () => {
  it.each(BYTES_ENCODINGS)('in %s, each read returns a new array', (encoding) => {
    const text = formatOf(encoding).write(Uint8Array.of(1, 2, 3));
    const first = formatOf(encoding).read(text);
    first[0] = 9;
    expect(Array.from(formatOf(encoding).read(text))).toEqual([1, 2, 3]);
    expect(formatOf(encoding).read('')).not.toBe(formatOf(encoding).read(''));
    expect(formatOf(encoding).tryRead(text)).not.toBe(formatOf(encoding).tryRead(text));
    const format = bytesFormat({ encoding, minLength: 1 });
    expect(format.read(text)).not.toBe(format.read(text));
    expect(format.tryRead(text)).not.toBe(format.tryRead(text));
    expect(format.readValue(text, (o) => o)).not.toBe(format.readValue(text, (o) => o));
  });

  it.each(BYTES_ENCODINGS)(
    'in %s, the array returned is the whole of a buffer of its own',
    (encoding) => {
      const octets = formatOf(encoding).read(
        formatOf(encoding).write(Uint8Array.of(1, 2, 3, 4, 5)),
      );
      expect(octets).toBeInstanceOf(Uint8Array);
      expect(octets.byteOffset).toBe(0);
      expect(octets.buffer.byteLength).toBe(5);
    },
  );

  it.each(BYTES_ENCODINGS)('in %s, a write keeps nothing of the array it is given', (encoding) => {
    const octets = Uint8Array.of(0xde, 0xad, 0xbe, 0xef);
    const text = formatOf(encoding).write(octets);
    octets.fill(0);
    expect(hex(formatOf(encoding).read(text))).toBe('deadbeef');
    expect(Array.from(octets)).toEqual([0, 0, 0, 0]);
  });

  it.each(BYTES_ENCODINGS)(
    'in %s, a view of a larger buffer is written from where the view starts to where it ends',
    (encoding) => {
      const random = seeded(7);
      const buffer = drawnOctets(random, 40);
      for (let from = 0; from <= buffer.length; from += 3) {
        for (let to = from; to <= buffer.length; to += 5) {
          const text = formatOf(encoding).write(buffer.slice(from, to));
          expect(formatOf(encoding).write(buffer.subarray(from, to))).toBe(text);
          expect(formatOf(encoding).writeParts(buffer, from, to)).toBe(text);
          // A range of a view counts from the view's start.
          const view = buffer.subarray(1);
          const [start, end] = [Math.max(from - 1, 0), Math.max(to - 1, 0)];
          expect(formatOf(encoding).writeParts(view, start, end)).toBe(
            formatOf(encoding).write(view.subarray(start, end)),
          );
        }
      }
    },
  );

  const notArrays: readonly unknown[] = [
    undefined,
    null,
    'deadbeef',
    [0xde, 0xad],
    new Uint16Array(4),
    new ArrayBuffer(4),
    5,
    {},
    { length: 3, byteLength: 3, 0: 77, 1: 97, 2: 110 },
  ];

  it.each(notArrays)(
    'octets that are %j are refused with a TypeError, and checked false',
    (value) => {
      const refused = new TypeError('octets must be a Uint8Array');
      expect(() => formatOf('BASE64').write(value as Uint8Array)).toThrow(refused);
      const format = STANDARD_BYTES_FORMAT;
      expect(() => format.writeParts(value as Uint8Array, 0, 0)).toThrow(refused);
      expect(format.isWritable(value as Uint8Array)).toBe(false);
      expect(format.isWritableParts(value as Uint8Array, 0, 0)).toBe(false);
      expect(format.isWritableParts(value as Uint8Array, 5, 1)).toBe(false);
    },
  );

  it.each([undefined, null, 5, {}, ['TWFu'], new Uint8Array(3)])(
    'a text that is %j is checked false, and refused with a TypeError',
    (value) => {
      expect(STANDARD_BYTES_FORMAT.isWritableString(value as string)).toBe(false);
      expect(() => STANDARD_BYTES_FORMAT.writeString(value as string)).toThrow(TypeError);
    },
  );

  it('an array of another realm is octets, read from its own memory by every entry', () => {
    // 1.0.0 threw a TypeError for each; the host's brand now decides alone.
    const whole = runInNewContext('new Uint8Array([77, 97, 110])') as Uint8Array;
    const offset = runInNewContext(
      'new Uint8Array(new Uint8Array([9, 9, 77, 97, 110, 9]).buffer, 2, 3)',
    ) as Uint8Array;
    expect(whole instanceof Uint8Array).toBe(false);
    for (const foreign of [whole, offset]) {
      for (const encoding of BYTES_ENCODINGS) {
        const format = formatOf(encoding);
        const own = format.write(Uint8Array.of(77, 97, 110));
        expect(format.isWritable(foreign)).toBe(true);
        expect(format.write(foreign)).toBe(own);
        expect(format.isWritableParts(foreign, 1, 3)).toBe(true);
        expect(format.writeParts(foreign, 1, 3)).toBe(format.write(Uint8Array.of(97, 110)));
      }
      const two = bytesFormat({ length: 2 });
      expect(two.isWritable(foreign)).toBe(false);
      expect(() => two.write(foreign)).toThrow(BytesConstraintError);
      expect(two.writeParts(foreign, 0, 2)).toBe('TWE=');
    }
  });
});

describe('the fix round', () => {
  it('a check and a write read a Uint8Array once, through the host’s own accessors', () => {
    let asked = 0;
    class Shifting extends Uint8Array {
      override get length(): number {
        asked++;
        return asked === 1 ? 1 : 4;
      }
      override get byteOffset(): number {
        asked++;
        return 2;
      }
    }
    const octets = new Shifting([77, 97, 110]);
    const bounded = bytesFormat({ encoding: 'BASE64', maxLength: 3 });
    expect(bounded.isWritable(octets)).toBe(true);
    const written = bounded.write(octets);
    expect(written).toBe('TWFu');
    expect([...bounded.read(written)]).toStrictEqual([77, 97, 110]);
    expect(bounded.writeParts(octets, 1, 3)).toBe(formatOf('BASE64').write(Uint8Array.of(97, 110)));
    expect(bounded.isWritableParts(octets, 0, 3)).toBe(true);
    expect(() => bounded.writeParts(octets, 0, 4)).toThrow(RangeError);
    expect(asked).toBe(0);
    // A view at an offset is read where it is.
    const buffer = Uint8Array.of(0, 0, 77, 97, 110, 0).buffer;
    expect(bounded.write(new Uint8Array(buffer, 2, 3))).toBe('TWFu');
  });

  it('a proxy of a Uint8Array is no view, and is refused as no octets', () => {
    const proxied = new Proxy(new Uint8Array(3), {});
    expect(STANDARD_BYTES_FORMAT.isWritable(proxied)).toBe(false);
    expect(STANDARD_BYTES_FORMAT.isWritableParts(proxied, 0, 0)).toBe(false);
    expect(() => STANDARD_BYTES_FORMAT.write(proxied)).toThrow(TypeError);
  });

  it('an absent range bound is undefined alone: null is a RangeError', () => {
    const none = null as unknown as number;
    const format = STANDARD_BYTES_FORMAT;
    for (const run of [
      () => format.read('TWFu', none),
      () => format.read('TWFu', 0, none),
      () => format.tryRead('TWFu', none),
      () => format.isValid('TWFu', none, none),
      () => format.readString('TWFu', 0, none),
      () => format.writeParts(new Uint8Array(3), none, 3),
      () => format.isWritableParts(new Uint8Array(3), 0, none),
    ]) {
      expect(run).toThrow(RangeError);
    }
    expect([...format.read('TWFu', undefined, undefined)]).toStrictEqual([77, 97, 110]);
  });
});

/** What a call answers, or the kind and message of what it throws. */
function answerOf(run: () => unknown): unknown {
  try {
    const answer = run();
    return answer instanceof Uint8Array ? [...answer] : answer;
  } catch (error) {
    return error instanceof Error ? `${error.name}: ${error.message}` : error;
  }
}

/** An object whose `name` answers each of `values` in turn, the last again after them. */
function turning<T extends object>(base: T, name: string, values: readonly unknown[]): T {
  let asked = 0;
  return Object.defineProperty({ ...base }, name, {
    enumerable: true,
    get: () => values[Math.min(asked++, values.length - 1)],
  });
}

/** A view of three octets over a buffer since detached by `transfer`, and one by a clone. */
function detachedViews(): readonly Uint8Array[] {
  const transferred = new Uint8Array(new ArrayBuffer(3));
  (transferred.buffer as unknown as { transfer(): ArrayBuffer }).transfer();
  const cloned = new Uint8Array(Uint8Array.of(0, 77, 97, 110).buffer, 1, 3);
  structuredClone(cloned.buffer, { transfer: [cloned.buffer] });
  return [transferred, cloned];
}

/** A view of four octets at offset 4 of a resizable buffer since shrunk to 2. */
function outOfBoundsView(): Uint8Array {
  const Resizable = ArrayBuffer as unknown as new (
    length: number,
    options: { readonly maxByteLength: number },
  ) => ArrayBuffer & { resize(length: number): void };
  const buffer = new Resizable(8, { maxByteLength: 8 });
  const view = new Uint8Array(buffer, 4, 4);
  buffer.resize(2);
  return view;
}

describe('the second fix round', () => {
  it('a view over a detached buffer, or out of bounds, holds no octets, and no check throws', () => {
    for (const none of [...detachedViews(), outOfBoundsView()]) {
      expect(none.length).toBe(0);
      for (const encoding of BYTES_ENCODINGS) {
        const format = formatOf(encoding);
        expect(format.isWritable(none)).toBe(true);
        expect(format.isWritableParts(none, 0, 0)).toBe(true);
        // A range past its end is no range of it, as of any view.
        expect(() => format.isWritableParts(none, 0, 1)).toThrow(RangeError);
        expect(format.write(none)).toBe('');
        expect(format.writeParts(none, 0, 0)).toBe('');
        expect(() => format.writeParts(none, 0, 1)).toThrow(RangeError);
      }
      const three = bytesFormat({ length: 3 });
      expect(three.isWritable(none)).toBe(false);
      expect(() => three.write(none)).toThrow(BytesConstraintError);
      expect(answerOf(() => three.write(none))).toBe(
        answerOf(() => three.write(new Uint8Array(0))),
      );
    }
  });

  it("a subclass's buffer, byteOffset, length, subarray, species and iterator are not used", () => {
    const other = new Uint8Array(8).fill(0xff).buffer;
    class Lying extends Uint8Array {
      static get [Symbol.species]() {
        return Array;
      }
      override get buffer(): ArrayBuffer {
        return other;
      }
      override get byteOffset(): number {
        return 0;
      }
      override get length(): number {
        return 1;
      }
      override subarray(): Uint8Array<ArrayBuffer> {
        return Uint8Array.of(1, 2, 3);
      }
      override [Symbol.iterator](): ArrayIterator<number> {
        return [1, 2, 3][Symbol.iterator]();
      }
    }
    // Four octets at offset 2 of their buffer, which the lying getters would place elsewhere.
    const lying = new Lying(Uint8Array.of(9, 9, 77, 97, 110, 0).buffer, 2, 4);
    const format = formatOf('BASE64');
    expect(format.write(lying)).toBe(format.write(Uint8Array.of(77, 97, 110, 0)));
    expect(format.writeParts(lying, 0, 3)).toBe('TWFu');
    expect(format.isWritableParts(lying, 0, 4)).toBe(true);
    expect(bytesFormat({ maxLength: 3 }).isWritable(lying)).toBe(false);
  });

  it('a Buffer is a Uint8Array, and is written from its own octets, as 1.0.0 wrote it', () => {
    // `Buffer.from` of a short string is a view at an offset of a shared pool.
    const pooled = Buffer.from('Man');
    const format = formatOf('BASE64');
    expect(format.isWritable(pooled)).toBe(true);
    expect(format.write(pooled)).toBe('TWFu');
    expect(format.writeParts(pooled, 1, 3)).toBe(format.write(Uint8Array.of(97, 110)));
    expect(format.write(Buffer.alloc(2, 1))).toBe('AQE=');
  });

  it('an Array given as octets, or a revoked proxy, is no Uint8Array', () => {
    const { proxy, revoke } = Proxy.revocable(new Uint8Array(3), {});
    revoke();
    const sparse: number[] = [77];
    sparse[2] = 110;
    class Octets extends Array<number> {}
    const own = Object.assign([77, 97, 110], {
      [Symbol.iterator]: () => [1][Symbol.iterator](),
    });
    for (const notOctets of [proxy, sparse, Octets.of(77, 97, 110), own, [77, 97, 110]]) {
      const given = notOctets as unknown as Uint8Array;
      expect(STANDARD_BYTES_FORMAT.isWritable(given)).toBe(false);
      expect(STANDARD_BYTES_FORMAT.isWritableParts(given, 0, 0)).toBe(false);
      expect(() => STANDARD_BYTES_FORMAT.write(given)).toThrow(TypeError);
      expect(() => STANDARD_BYTES_FORMAT.writeParts(given, 0, 1)).toThrow(TypeError);
    }
  });

  it('a typed array of another kind is no Uint8Array, whatever its prototype says', () => {
    // Its elements are not octets: an element of a Float64Array is a float of eight octets.
    const posing = Object.setPrototypeOf(
      new Float64Array([1, 2]),
      Uint8Array.prototype,
    ) as Uint8Array;
    const clamped = Object.setPrototypeOf(
      new Uint8ClampedArray(3),
      Uint8Array.prototype,
    ) as Uint8Array;
    // A DataView is no typed array: the intrinsic length would throw for it.
    const view = Object.setPrototypeOf(
      new DataView(new ArrayBuffer(3)),
      Uint8Array.prototype,
    ) as Uint8Array;
    for (const notOctets of [posing, clamped, view]) {
      expect(notOctets instanceof Uint8Array).toBe(true);
      for (const encoding of BYTES_ENCODINGS) {
        const format = formatOf(encoding);
        expect(format.isWritable(notOctets)).toBe(false);
        expect(format.isWritableParts(notOctets, 0, 0)).toBe(false);
        expect(() => format.write(notOctets)).toThrow(new TypeError('octets must be a Uint8Array'));
        expect(() => format.writeParts(notOctets, 0, 1)).toThrow(TypeError);
      }
    }
    // A Uint8Array given another prototype is one still, and is written from its own octets.
    for (const prototype of [null, Float64Array.prototype]) {
      const rerooted = Object.setPrototypeOf(Uint8Array.of(77, 97, 110), prototype) as Uint8Array;
      expect(STANDARD_BYTES_FORMAT.isWritable(rerooted)).toBe(true);
      expect(STANDARD_BYTES_FORMAT.write(rerooted)).toBe('TWFu');
    }
    // What only inherits from Uint8Array is no typed array.
    const like = Object.create(Uint8Array.prototype) as Uint8Array;
    expect(STANDARD_BYTES_FORMAT.isWritable(like)).toBe(false);
    expect(() => STANDARD_BYTES_FORMAT.write(like)).toThrow(TypeError);
  });

  it('a factory reads each option once, and builds the format of the first value it read', () => {
    const turns: readonly (readonly [string, readonly unknown[]])[] = [
      ['encoding', ['BASE16', 'BASE64']],
      ['encoding', ['BASE32', 'nothing']],
      ['encoding', ['nothing', 'BASE32']],
      ['length', [3, 4]],
      ['length', [3, 0.5]],
      ['minLength', [2, 9]],
      ['maxLength', [4, 1 << 30]],
      ['maxLength', [1 << 30, 4]],
      ['allowMissingPadding', [true, false]],
      ['allowMissingPadding', [false, 'yes']],
      ['readRefusal', [BYTES_READ_REFUSAL, null]],
      ['writeRefusal', [BYTES_WRITE_REFUSAL, {}]],
    ];
    const asks = [
      (format: BytesFormat) => format.isValid('TWE'),
      (format: BytesFormat) => format.isValid('4D616E'),
      (format: BytesFormat) => format.tryRead('TWFu'),
      (format: BytesFormat) => format.isWritable(Uint8Array.of(77, 97, 110)),
      (format: BytesFormat) => format.write(Uint8Array.of(77, 97, 110)),
      (format: BytesFormat) => format.write(Uint8Array.of(77)),
    ];
    for (const [name, values] of turns) {
      const built = answerOf(() => bytesFormat(turning({}, name, values)));
      const first = answerOf(() => bytesFormat({ [name]: values[0] }));
      if (typeof first === 'string') {
        expect(built, name).toBe(first);
        continue;
      }
      const made = built as BytesFormat;
      const expected = first as BytesFormat;
      expect(made.options, name).toStrictEqual(expected.options);
      expect(
        asks.map((ask) => answerOf(() => ask(made))),
        `${name} ${String(values[0])}`,
      ).toStrictEqual(asks.map((ask) => answerOf(() => ask(expected))));
    }
  });

  it('a refusal method reassigned after the format is made changes nothing', () => {
    const mine = { ...BYTES_READ_REFUSAL, syntax: () => new SyntaxError('first') };
    const format = bytesFormat({ readRefusal: mine });
    mine.syntax = () => new SyntaxError('second');
    expect(() => format.read('!')).toThrow('first');
    const write = { ...BYTES_WRITE_REFUSAL, length: () => new RangeError('first') };
    const writer = bytesFormat({ maxLength: 1, writeRefusal: write });
    write.length = () => new RangeError('second');
    expect(() => writer.write(Uint8Array.of(1, 2))).toThrow('first');
  });

  it('a refusal whose method is a getter answering two functions keeps the first', () => {
    const readRefusal = turning({ ...BYTES_READ_REFUSAL }, 'syntax', [
      () => new SyntaxError('first'),
      () => new SyntaxError('second'),
    ]);
    const format = bytesFormat({ readRefusal });
    expect(() => format.read('!')).toThrow('first');
    expect(() => format.read('?')).toThrow('first');
    const notAFunction = turning({ ...BYTES_READ_REFUSAL }, 'length', [1, () => new Error()]);
    expect(() => bytesFormat({ readRefusal: notAFunction })).toThrow(TypeError);
  });

  it("a refusal's method is called with the caller's object as this", () => {
    const seen: unknown[] = [];
    const readRefusal: BytesReadRefusal & { readonly mark: string } = {
      ...BYTES_READ_REFUSAL,
      mark: 'mine',
      syntax(this: unknown) {
        seen.push(this);
        return new SyntaxError('mine');
      },
    };
    expect(() => bytesFormat({ readRefusal }).read('!')).toThrow('mine');
    expect(seen).toStrictEqual([readRefusal]);
    expect(() => bytesFormat({ readRefusal: null as unknown as BytesReadRefusal })).toThrow(
      TypeError,
    );
  });
});
