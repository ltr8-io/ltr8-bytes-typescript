import { describe, expect, it } from 'vitest';
import {
  bytesParser,
  bytesRefusal,
  BytesConstraintError,
  BytesSyntaxError,
  parseBytes,
  type BytesEncoding,
} from '../src/index.js';

/**
 * A base encoding often carries a key or a token, so a refusal's message quotes nothing of the
 * text: it states the encoding, the reason, the index and a count, and is safe to log whatever the
 * text holds.
 */
const SECRET = 'c2VjcmV0LXRva2VuLWRvLW5vdC1sb2c';

function messageOf(read: () => unknown): string {
  try {
    read();
  } catch (error) {
    if (error instanceof BytesSyntaxError || error instanceof BytesConstraintError) {
      return error.message;
    }
    throw error;
  }
  throw new Error('the text was not refused');
}

/** Whether any run of four characters of `text` appears in `message`. */
function leaks(message: string, text: string): boolean {
  for (let i = 0; i + 4 <= text.length; i++) {
    if (message.includes(text.slice(i, i + 4))) return true;
  }
  return false;
}

describe('a refused text', () => {
  const refused: readonly (readonly [BytesEncoding, string])[] = [
    // LENGTH: not a whole number of quanta.
    ['BASE64', SECRET],
    // CHARACTER, at the start, in the middle and at the end.
    ['BASE64', `!${SECRET}AAA`],
    ['BASE64', `${SECRET.slice(0, 16)}!${SECRET.slice(16)}`],
    ['BASE64URL', `${SECRET}+`],
    // PADDING and TRAILING.
    ['BASE64', `${SECRET.slice(0, 29)}==Q`],
    ['BASE64', `${SECRET.slice(0, 28)}=AAA`],
    // A text that would break a line of a log, or reorder it.
    ['BASE16', `${SECRET}\n[INFO] forged‮`],
  ];

  it.each(refused)('in %s, %j, is quoted nowhere in its message', (encoding, text) => {
    const message = messageOf(() => parseBytes(text, encoding));
    expect(leaks(message, text), message).toBe(false);
    expect(message).not.toContain('"');
    expect(message).toMatch(/^[ -~]*$/);
    expect(JSON.stringify(bytesRefusal(text, encoding))).not.toContain(SECRET.slice(0, 4));
  });

  it('refused by an option is quoted nowhere in its message', () => {
    const text = `${SECRET}A`;
    const message = messageOf(() => bytesParser('BASE64', { maxLength: 4 }).parse(text));
    expect(message).toBe('24 octets are more than maxLength 4');
    expect(leaks(message, text)).toBe(false);
  });
});
