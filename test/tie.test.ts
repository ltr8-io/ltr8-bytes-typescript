import { describe, expect, it } from 'vitest';
import {
  BytesConstraintError,
  bytesFormat,
  BytesSyntaxError,
  type BytesEncoding,
  type BytesFormat,
  type BytesFormatOptions,
} from '../src/index.js';

/**
 * A caller shaped as TSON's tie: a type's facets, as TSON's `bytes` type holds them, made into one
 * configured format, and a field's type bound to the format's read and write of it, by name. A
 * type of the caller's own is read through `readValue` and written through `writeParts`. No part
 * of it is the library's, and nothing of TSON is used.
 */

// The facets, as TSON's record holds them.
interface BytesType {
  readonly encoding: 'BASE64' | 'BASE64URL' | 'BASE32' | 'HEX';
  readonly length?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
}

function configure(facets: BytesType): BytesFormat {
  const encoding: BytesEncoding = facets.encoding === 'HEX' ? 'BASE16' : facets.encoding;
  const options: BytesFormatOptions = { encoding };
  return bytesFormat({
    ...options,
    ...(facets.length === undefined ? {} : { length: facets.length }),
    ...(facets.minLength === undefined ? {} : { minLength: facets.minLength }),
    ...(facets.maxLength === undefined ? {} : { maxLength: facets.maxLength }),
  });
}

/** A read and a write of one type, each bound to the format. */
interface Tie<T> {
  readonly read: (text: string) => T;
  readonly write: (value: T) => string;
}

/** The kinds of field a tie binds, each to the names of its read and write on a format. */
const BOUND = {
  octets: ['read', 'write'],
  text: ['readString', 'writeString'],
} as const;

interface Bound {
  readonly octets: Uint8Array;
  readonly text: string;
}

function tie<K extends keyof Bound>(format: BytesFormat, kind: K): Tie<Bound[K]> {
  const [read, write] = BOUND[kind];
  // Each is a property of the frozen format, and is called with no `this`.
  const reading = format[read] as (text: string) => Bound[K];
  const writing = format[write] as (value: Bound[K]) => string;
  return { read: (text) => reading(text), write: (value) => writing(value) };
}

/** A type of the caller's own: a key, known by its octets alone. */
class Key {
  constructor(
    readonly octets: Uint8Array,
    readonly from: number,
    readonly to: number,
  ) {}
}

function tieKey(format: BytesFormat): Tie<Key> {
  return {
    read: (text) => format.readValue(text, (octets, from, to) => new Key(octets, from, to)),
    write: (key) => format.writeParts(key.octets, key.from, key.to),
  };
}

describe('a tie of a configured format', () => {
  const facets: readonly BytesType[] = [
    { encoding: 'BASE64' },
    { encoding: 'BASE64URL', maxLength: 32 },
    { encoding: 'BASE32', minLength: 1 },
    { encoding: 'HEX', length: 4 },
  ];

  it.each(facets)('of %j reads and writes octets and the text as given', (type) => {
    const format = configure(type);
    const octets = tie(format, 'octets');
    const text = tie(format, 'text');
    const written = format.write(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(octets.write(octets.read(written))).toBe(written);
    expect(text.read(written)).toBe(written);
    expect(text.write(written)).toBe(written);
    expect(() => octets.read(`${written}$`)).toThrow(BytesSyntaxError);
    expect(() => text.write(`${written}$`)).toThrow(BytesSyntaxError);
  });

  it('holds the facets as the format’s options', () => {
    const format = configure({ encoding: 'HEX', length: 4, minLength: 1 });
    expect(format.options).toEqual({
      encoding: 'BASE16',
      length: 4,
      minLength: 1,
      maxLength: 134_217_728,
      allowMissingPadding: false,
    });
    expect(() => tie(format, 'octets').write(Uint8Array.of(1))).toThrow(BytesConstraintError);
    expect(() => tie(format, 'text').read('01')).toThrow(BytesConstraintError);
  });

  it('reads a type of the caller’s own, and writes it from its parts', () => {
    const format = configure({ encoding: 'BASE64', length: 3 });
    const keys = tieKey(format);
    const key = keys.read('TWFu');
    expect(key).toBeInstanceOf(Key);
    expect(Array.from(key.octets.subarray(key.from, key.to))).toEqual([0x4d, 0x61, 0x6e]);
    expect(keys.write(key)).toBe('TWFu');
    const within = new Key(Uint8Array.of(9, 0x4d, 0x61, 0x6e, 9), 1, 4);
    expect(keys.write(within)).toBe('TWFu');
    expect(() => keys.write(new Key(within.octets, 0, 4))).toThrow(BytesConstraintError);
    expect(() => keys.read('TWE=')).toThrow(BytesConstraintError);
  });
});
