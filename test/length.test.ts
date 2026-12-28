import { constants } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  BytesConstraintError,
  bytesFormat,
  bytesOptionViolations,
  type BytesEncoding,
} from '../src/index.js';
import { formatOf, QUANTUM, refusalOf, stated } from './support.js';

/**
 * The two sizes the library holds a text and octets to, on texts of them: 16 MiB of octets where
 * a format is given no other, and 128 MiB, the most one may be given and the most beside an exact
 * length. The hub's suite holds no text so long.
 */

const USUAL = 16 * 1024 * 1024;
const MOST = 128 * 1024 * 1024;
const { MAX_STRING_LENGTH } = constants;

const ZERO: Readonly<Record<BytesEncoding, string>> = {
  BASE64: 'A',
  BASE64URL: 'A',
  BASE32: 'A',
  BASE16: '0',
};

/** The characters of one octet past a whole number of quanta. */
const BITS: Readonly<Record<BytesEncoding, number>> = {
  BASE64: 6,
  BASE64URL: 6,
  BASE32: 5,
  BASE16: 4,
};

/** The text of `count` octets of zero, made of its length and its padding alone. */
function zeros(encoding: BytesEncoding, count: number): string {
  const characters = Math.ceil((count * 8) / BITS[encoding]);
  const length = Math.ceil(characters / QUANTUM[encoding]) * QUANTUM[encoding];
  return ZERO[encoding].repeat(characters) + '='.repeat(length - characters);
}

describe('the text of zeros these tests read', () => {
  it.each(BYTES_ENCODINGS)('in %s, is the text the library writes', (encoding) => {
    for (let count = 0; count < 20; count++) {
      expect(zeros(encoding, count)).toBe(formatOf(encoding).write(new Uint8Array(count)));
    }
  });
});

describe('a text of 16 MiB', () => {
  // Texts of some 33 million characters are made and read: seconds under load.
  it.each(BYTES_ENCODINGS)(
    'in %s, is read by default, and one octet more is not',
    { timeout: 60_000 },
    (encoding) => {
      const longest = zeros(encoding, USUAL);
      expect(formatOf(encoding).read(longest).length).toBe(USUAL);
      expect(formatOf(encoding).tryRead(longest)?.length).toBe(USUAL);
      expect(formatOf(encoding).isValid(longest)).toBe(true);
      expect(refusalOf(formatOf(encoding), longest)).toBeUndefined();
      expect(formatOf(encoding).readString(longest)).toBe(longest);
      expect(formatOf(encoding).writeString(longest)).toBe(longest);

      const refused = { constraint: 'MAX_LENGTH', count: USUAL + 1, bound: USUAL };
      const longer = zeros(encoding, USUAL + 1);
      expect(() => formatOf(encoding).read(longer)).toThrow(BytesConstraintError);
      expect(() => formatOf(encoding).read(longer)).toThrow(
        '16777217 octets are more than maxLength 16777216',
      );
      expect(formatOf(encoding).tryRead(longer)).toBeUndefined();
      expect(formatOf(encoding).isValid(longer)).toBe(false);
      expect(refusalOf(formatOf(encoding), longer)).toEqual(refused);
      expect(stated(() => formatOf(encoding).readString(longer))).toEqual(refused);
      expect(stated(() => formatOf(encoding).writeString(longer))).toEqual(refused);
      expect(bytesFormat({ encoding: encoding, maxLength: USUAL + 1 }).isValid(longer)).toBe(true);
      expect(bytesFormat({ encoding: encoding, length: USUAL + 1 }).isValid(longer)).toBe(true);
      expect(stated(() => formatOf(encoding).read(`$${longer.slice(1)}`))).toEqual(refused);
    },
  );

  // A write is held to the bound a read is, so that what a format writes it reads back.
  it.each(BYTES_ENCODINGS)(
    'in %s, is written by default, and one octet more is not',
    (encoding) => {
      const format = formatOf(encoding);
      const most = new Uint8Array(USUAL);
      expect(format.isWritable(most)).toBe(true);
      expect(format.write(most)).toBe(zeros(encoding, USUAL));
      const more = new Uint8Array(USUAL + 1);
      expect(format.isWritable(more)).toBe(false);
      expect(stated(() => format.write(more))).toEqual({
        constraint: 'MAX_LENGTH',
        count: USUAL + 1,
        bound: USUAL,
      });
      expect(bytesFormat({ encoding, maxLength: USUAL + 1 }).write(more)).toBe(
        zeros(encoding, USUAL + 1),
      );
    },
  );
});

describe('a text of 128 MiB', () => {
  // Two texts of some 180 million characters are made and read: seconds, and many more under load.
  it(
    'is read where maxLength is that, or a length is, and one octet more is not',
    { timeout: 120_000 },
    () => {
      const format = bytesFormat({ encoding: 'BASE64', maxLength: MOST });
      const longest = zeros('BASE64', MOST);
      expect(format.read(longest).length).toBe(MOST);
      expect(format.isValid(longest)).toBe(true);
      const longer = zeros('BASE64', MOST + 1);
      const most = { constraint: 'MAX_LENGTH', count: MOST + 1, bound: MOST };
      expect(refusalOf(format, longer)).toEqual(most);
      expect(format.tryRead(longer)).toBeUndefined();
      expect(bytesOptionViolations({ maxLength: MOST + 1 })).toHaveLength(1);

      // ltr8-io/ltr8-bytes#58: beside an exact length and no maxLength, the most is 128 MiB, and
      // a text past it is refused for that, where it was refused for the length.
      for (const options of [{ length: 1000 }, { length: 1000, minLength: 1 }]) {
        const exact = bytesFormat(options);
        expect(refusalOf(exact, longest)).toEqual({
          constraint: 'LENGTH',
          count: MOST,
          bound: 1000,
        });
        expect(refusalOf(exact, longer)).toEqual(most);
        expect(exact.isValid(longer)).toBe(false);
      }
      expect(bytesFormat({ length: MOST }).isValid(longest)).toBe(true);
    },
  );

  it(
    'of octets is written where maxLength or a length admits it, and one octet more is not',
    { timeout: 120_000 },
    () => {
      const most = new Uint8Array(MOST);
      const more = new Uint8Array(MOST + 1);
      for (const options of [{ length: 1000 }, { length: 1000, minLength: 1 }]) {
        const exact = bytesFormat(options);
        const length = { constraint: 'LENGTH', count: MOST, bound: 1000 };
        const past = { constraint: 'MAX_LENGTH', count: MOST + 1, bound: MOST };
        expect(stated(() => exact.write(most))).toEqual(length);
        expect(stated(() => exact.write(more))).toEqual(past);
        expect(stated(() => exact.writeParts(more, 0, MOST + 1))).toEqual(past);
        expect(exact.isWritable(more)).toBe(false);
      }
      const widest = bytesFormat({ maxLength: MOST });
      expect(widest.isWritable(most)).toBe(true);
      expect(widest.isWritableParts(more, 1, MOST + 1)).toBe(true);
      expect(widest.write(most)).toBe(zeros('BASE64', MOST));
      expect(widest.isWritable(more)).toBe(false);
      const past = { constraint: 'MAX_LENGTH', count: MOST + 1, bound: MOST };
      expect(stated(() => widest.write(more))).toEqual(past);
      expect(stated(() => widest.writeParts(more, 0, MOST + 1))).toEqual(past);
    },
  );

  // The longest text a format writes is base16's of 128 MiB, 268,435,456 UTF-16 units, within the
  // host's longest string, 536,870,888 units in Node 24 and 26; so no write the options admit is
  // refused by the host. Octets past 128 MiB are refused for MAX_LENGTH before any text is made.
  it(
    'of octets in base16 is the longest text written, and the host holds it',
    { timeout: 120_000 },
    () => {
      const widest = bytesFormat({ encoding: 'BASE16', maxLength: MOST });
      const text = widest.write(new Uint8Array(MOST));
      expect(text.length).toBe(2 * MOST);
      expect(widest.isValid(text)).toBe(true);
      expect(text.length).toBeLessThanOrEqual(MAX_STRING_LENGTH);
    },
  );
});

describe('the octets read', () => {
  it('are over an ArrayBuffer, by their type and as they are', () => {
    // What takes octets over an `ArrayBuffer` alone, as `Blob` and `crypto.subtle` do.
    const take = (octets: Uint8Array<ArrayBuffer>): boolean => octets.buffer instanceof ArrayBuffer;
    const format = bytesFormat({ encoding: 'BASE64' });
    expect(take(formatOf('BASE64').read('TWFu'))).toBe(true);
    expect(take(format.read('TWFu'))).toBe(true);
    for (const octets of [formatOf('BASE64').tryRead('TWFu'), format.tryRead('TWFu')]) {
      expect(octets !== undefined && take(octets)).toBe(true);
    }
  });

  it('are asked of octets alone: what only inherits from Uint8Array is none', () => {
    const like = Object.create(Uint8Array.prototype) as Uint8Array;
    const refused = new TypeError('octets must be a Uint8Array');
    expect(() => formatOf('BASE64').write(like)).toThrow(refused);
    expect(bytesFormat({ encoding: 'BASE64' }).isWritable(like)).toBe(false);
  });
});

describe('README.md', () => {
  it('states the bounds the library holds', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const row = /^\| Any of the four +\| ([\d,]+) \(16 MiB\) +\| ([\d,]+) \(128 MiB\) +\|/mu.exec(
      readme,
    );
    expect(row?.slice(1)).toEqual(['16,777,216', '134,217,728']);
    expect(readme).toContain('16777217 octets are more than maxLength 16777216');
  });
});
