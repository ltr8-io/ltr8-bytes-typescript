import { describe, expect, it } from 'vitest';
import {
  BytesConstraintError,
  bytesFormat,
  BytesSyntaxError,
  type BytesEncoding,
} from '../src/index.js';
import { formatOf } from './support.js';

/**
 * A refusal's message names the encoding, what was wrong, the index and a count, and nothing of
 * the text, which may be a key or a token: it can be logged whatever the text holds.
 */
function messageOf(text: string, encoding: BytesEncoding): string {
  try {
    formatOf(encoding).read(text);
  } catch (e) {
    if (e instanceof BytesSyntaxError) {
      return e.message;
    }
    throw e;
  }
  return 'accepted';
}

describe('the message of a refusal', () => {
  const messages: readonly (readonly [BytesEncoding, string, string])[] = [
    ['BASE64', 'TW\n=', 'expected a base64 character at index 2'],
    ['BASE64', `${'A'.repeat(44)}$AAA`, `expected a base64 character at index 44`],
    ['BASE32', 'MY=', 'expected base32 in a multiple of 8 characters, found 3'],
    ['BASE32', 'MZXW6Y==', 'padding that cannot end base32 at index 6'],
    [
      'BASE64URL',
      '-_==-_-_',
      'expected the end of the base64url after its padding, found more at index 4',
    ],
    ['BASE64', 'TWE', 'expected base64 in a multiple of 4 characters, found 3'],
    ['BASE64URL', 'T===', 'padding that cannot end base64url at index 1'],
    ['BASE16', 'abc', 'expected base16 in a multiple of 2 characters, found 3'],
    ['BASE16', 'zz', 'expected a base16 character at index 0'],
    ['BASE32', 'my======', 'expected a base32 character at index 0'],
    ['BASE16', 'x'.repeat(40), `expected a base16 character at index 0`],
    ['BASE16', 'x'.repeat(42), `expected a base16 character at index 0`],
    ['BASE16', 'x'.repeat(1001), `expected base16 in a multiple of 2 characters, found 1001`],
    ['BASE64', 'TWFu\n[INFO] forged', 'expected base64 in a multiple of 4 characters, found 18'],
    // RIGHT-TO-LEFT OVERRIDE, which would reorder the line it is written to.
    ['BASE16', '\u202eab\u202e', 'expected a base16 character at index 0'],
    ['BASE16', '"\\', 'expected a base16 character at index 0'],
    // GRINNING FACE, two UTF-16 units and one character, counted one.
    ['BASE16', '\u{1f600}', 'expected base16 in a multiple of 2 characters, found 1'],
    ['BASE16', '\u{1f600}a', 'expected a base16 character at index 0'],
    ['BASE16', '\ud83dA', 'expected a base16 character at index 0'],
    ['BASE16', '\u007fA', 'expected a base16 character at index 0'],
    ['BASE16', `${'a'.repeat(39)}\u{1f600}bc`, `expected a base16 character at index 39`],
  ];

  it.each(messages)('in %s, for %j it is %j', (encoding, text, message) => {
    expect(messageOf(text, encoding)).toBe(message);
  });

  it('a refused number of octets says how many there are and what refused them', () => {
    const messages: string[] = [];
    for (const read of [
      () => bytesFormat({ encoding: 'BASE32', minLength: 2 }).read('MY======'),
      () => bytesFormat({ encoding: 'BASE16', maxLength: 4 }).read('aabbccddee'),
      () => bytesFormat({ encoding: 'BASE64', length: 32 }).read('TWFu'),
    ]) {
      try {
        read();
      } catch (e) {
        if (!(e instanceof BytesConstraintError)) {
          throw e;
        }
        messages.push(e.message);
      }
    }
    expect(messages).toEqual([
      '1 octets are fewer than minLength 2',
      '5 octets are more than maxLength 4',
      '3 octets are not length 32',
    ]);
  });
});

describe('the message of a refusal of a range', () => {
  it('counts the range, not the whole text', () => {
    let message = '';
    try {
      formatOf('BASE64').read('xxxxTWFxxxx', 4, 7);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toBe('expected base64 in a multiple of 4 characters, found 3');
  });

  it('a constraint counts octets by the code points of the range, a character beyond the BMP one', () => {
    const format = bytesFormat({ encoding: 'BASE16', maxLength: 1 });
    for (const read of [
      () => format.read('\u{1f600}abc'),
      () => format.read('xx\u{1f600}abcxx', 2, 7),
    ]) {
      let refused: unknown;
      try {
        read();
      } catch (e) {
        refused = e;
      }
      expect(refused).toBeInstanceOf(BytesConstraintError);
      expect(refused).toMatchObject({ constraint: 'MAX_LENGTH', count: 2, bound: 1 });
      expect((refused as Error).message).toBe('2 octets are more than maxLength 1');
    }
  });
});
