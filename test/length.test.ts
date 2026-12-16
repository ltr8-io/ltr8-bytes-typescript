import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  BytesConstraintError,
  bytesOptionViolations,
  bytesParser,
  bytesRefusal,
  bytesText,
  isValidBytes,
  parseBytes,
  tryParseBytes,
  type BytesEncoding,
} from '../src/index.js';
import { QUANTUM } from './support.js';

/**
 * The two sizes the library holds a text to, on texts of them: 16 MiB of octets where a parser is
 * given no other, and 128 MiB, the most one may be given. The hub's suite holds no text so long.
 */

const USUAL = 16 * 1024 * 1024;
const MOST = 128 * 1024 * 1024;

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
      expect(zeros(encoding, count)).toBe(bytesText(new Uint8Array(count), encoding));
    }
  });
});

describe('a text of 16 MiB', () => {
  it.each(BYTES_ENCODINGS)('in %s, is read by default, and one octet more is not', (encoding) => {
    const longest = zeros(encoding, USUAL);
    expect(parseBytes(longest, encoding).length).toBe(USUAL);
    expect(tryParseBytes(longest, encoding)?.length).toBe(USUAL);
    expect(isValidBytes(longest, encoding)).toBe(true);
    expect(bytesRefusal(longest, encoding)).toBeUndefined();
    expect(bytesParser(encoding).isValid(longest)).toBe(true);

    const refused = { constraint: 'MAX_LENGTH', count: USUAL + 1, bound: USUAL };
    const longer = zeros(encoding, USUAL + 1);
    expect(() => parseBytes(longer, encoding)).toThrow(BytesConstraintError);
    expect(() => parseBytes(longer, encoding)).toThrow(
      '16777217 octets are more than maxLength 16777216',
    );
    expect(tryParseBytes(longer, encoding)).toBeUndefined();
    expect(isValidBytes(longer, encoding)).toBe(false);
    expect(bytesRefusal(longer, encoding)).toEqual(refused);
    expect(bytesParser(encoding).refusal(longer)).toEqual(refused);
    expect(bytesParser(encoding, { maxLength: USUAL + 1 }).isValid(longer)).toBe(true);
    expect(bytesParser(encoding, { length: USUAL + 1 }).isValid(longer)).toBe(true);
    expect(bytesRefusal(`$${longer.slice(1)}`, encoding)).toEqual(refused);
  });
});

describe('a text of 128 MiB', () => {
  // Two texts of some 180 million characters are made and read: seconds, and many more under load.
  it('is read where maxLength is that, and one octet more is not', { timeout: 60_000 }, () => {
    const parser = bytesParser('BASE64', { maxLength: MOST });
    const longest = zeros('BASE64', MOST);
    expect(parser.parse(longest).length).toBe(MOST);
    expect(parser.isValid(longest)).toBe(true);
    const longer = zeros('BASE64', MOST + 1);
    expect(parser.refusal(longer)).toEqual({
      constraint: 'MAX_LENGTH',
      count: MOST + 1,
      bound: MOST,
    });
    expect(parser.tryParse(longer)).toBeUndefined();
    expect(bytesOptionViolations({ maxLength: MOST + 1 })).toHaveLength(1);
  });
});

describe('the octets read', () => {
  it('are over an ArrayBuffer, by their type and as they are', () => {
    // What takes octets over an `ArrayBuffer` alone, as `Blob` and `crypto.subtle` do.
    const take = (octets: Uint8Array<ArrayBuffer>): boolean => octets.buffer instanceof ArrayBuffer;
    const parser = bytesParser('BASE64');
    expect(take(parseBytes('TWFu', 'BASE64'))).toBe(true);
    expect(take(parser.parse('TWFu'))).toBe(true);
    for (const octets of [tryParseBytes('TWFu', 'BASE64'), parser.tryParse('TWFu')]) {
      expect(octets !== undefined && take(octets)).toBe(true);
    }
  });

  it('are asked of octets alone: what only inherits from Uint8Array is none', () => {
    const like = Object.create(Uint8Array.prototype) as Uint8Array;
    const refused = new TypeError('octets must be a Uint8Array');
    expect(() => bytesText(like, 'BASE64')).toThrow(refused);
    expect(() => bytesParser('BASE64').violation(like)).toThrow(refused);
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
