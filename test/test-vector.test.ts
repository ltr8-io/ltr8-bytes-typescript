import { describe, expect, it } from 'vitest';
import { type BytesEncoding } from '../src/index.js';
import { formatOf } from './support.js';

/**
 * The test vectors of RFC 4648, section 10, both ways, for every encoding. Base64url's are
 * base64's, whose seven texts hold no `+` or `/`. The RFC writes base16 in upper case, which
 * this library reads, and writes in lower case.
 */
function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function bothWays(encoding: BytesEncoding, octets: string, text: string): void {
  expect(Array.from(formatOf(encoding).read(text))).toEqual(Array.from(ascii(octets)));
  expect(formatOf(encoding).write(ascii(octets))).toBe(text);
}

describe('the test vectors of RFC 4648', () => {
  it.each([
    ['', ''],
    ['f', 'Zg=='],
    ['fo', 'Zm8='],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg=='],
    ['fooba', 'Zm9vYmE='],
    ['foobar', 'Zm9vYmFy'],
  ])('base64 and base64url of %j are %j', (octets, text) => {
    bothWays('BASE64', octets, text);
    bothWays('BASE64URL', octets, text);
  });

  it.each([
    ['', ''],
    ['f', 'MY======'],
    ['fo', 'MZXQ===='],
    ['foo', 'MZXW6==='],
    ['foob', 'MZXW6YQ='],
    ['fooba', 'MZXW6YTB'],
    ['foobar', 'MZXW6YTBOI======'],
  ])('base32 of %j is %j', (octets, text) => {
    bothWays('BASE32', octets, text);
  });

  it.each([
    ['', ''],
    ['f', '66'],
    ['fo', '666F'],
    ['foo', '666F6F'],
    ['foob', '666F6F62'],
    ['fooba', '666F6F6261'],
    ['foobar', '666F6F626172'],
  ])('base16 of %j is %j, written in lower case', (octets, text) => {
    expect(Array.from(formatOf('BASE16').read(text))).toEqual(Array.from(ascii(octets)));
    expect(formatOf('BASE16').write(ascii(octets))).toBe(text.toLowerCase());
  });
});
