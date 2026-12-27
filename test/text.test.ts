import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { BYTES_ENCODINGS, bytesFormat, STANDARD_BYTES_FORMAT } from '../src/index.js';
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

  it('an array of another realm is refused, and a copy of it is read', () => {
    const foreign = runInNewContext('new Uint8Array([77, 97, 110])') as Uint8Array;
    expect(() => formatOf('BASE64').write(foreign)).toThrow(TypeError);
    expect(STANDARD_BYTES_FORMAT.isWritable(foreign)).toBe(false);
    expect(formatOf('BASE64').write(new Uint8Array(foreign))).toBe('TWFu');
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
