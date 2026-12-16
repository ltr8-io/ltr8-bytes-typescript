import { codePointLength } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  bytesOptionViolations,
  bytesParser,
  bytesRefusal,
  bytesText,
  BytesConstraintError,
  BytesSyntaxError,
  isValidBytes,
  parseBytes,
  tryParseBytes,
  type BytesEncoding,
  type BytesRefusal,
} from '../src/index.js';
import { below, drawnText, POOL, seeded } from './support.js';

/**
 * A refusal holds nothing of the input: no character, no quotation, no field of the text and no
 * cause. A base encoding often carries a key or a token, so what a refusal says is its encoding,
 * its reason, its index and a count, and it is safe to log whatever the text holds. A caller that
 * would show the text has it.
 */

/**
 * A secret in each encoding's alphabet, of letters and digits mixed so that no three characters of
 * it are in any message's words or numbers.
 */
const SECRET: Readonly<Record<BytesEncoding, string>> = {
  BASE64: 'Zq7Wv3KxPm9b',
  BASE64URL: 'Zq7Wv3KxPm9b',
  BASE32: 'ZQ7WV3KX',
  BASE16: '7e3fb9d2c4a1',
};

function pieces(secret: string): string[] {
  return Array.from({ length: secret.length - 2 }, (_, i) => secret.slice(i, i + 3));
}

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
    throw caught;
  }
  throw new Error('nothing thrown');
}

/** The message and every own field of an error and of each error its `cause` chain holds. */
function said(error: unknown): string[] {
  const out: string[] = [];
  let at: unknown = error;
  while (at instanceof Error) {
    out.push(at.message, ...Object.values(at).map(String));
    at = at.cause;
  }
  expect(at).toBeUndefined();
  return out;
}

function expectNothingOf(secret: string, words: readonly string[]): void {
  for (const word of words) {
    for (const piece of pieces(secret)) expect(word).not.toContain(piece);
  }
}

const S64 = SECRET.BASE64;
const S32 = SECRET.BASE32;
const S16 = SECRET.BASE16;

/** Each kind of refusal of a text, the secret where it is found and around it. */
const REFUSED: readonly (readonly [BytesEncoding, string, BytesRefusal])[] = [
  ['BASE64', `${S64}Q`, { reason: 'LENGTH' }],
  ['BASE64', `${S64.slice(0, 6)}!${S64.slice(6)}AAA`, { reason: 'CHARACTER', index: 6 }],
  ['BASE64', `${S64.slice(0, 9)}===${S64.slice(9)}A`, { reason: 'PADDING', index: 9 }],
  ['BASE64', `${S64.slice(0, 6)}==${S64.slice(6)}AA`, { reason: 'TRAILING', index: 8 }],
  // A line break, and RIGHT-TO-LEFT OVERRIDE, which would reorder the line it is written to.
  ['BASE64', `${S64.slice(0, 5)}\n${S64.slice(5)}\u202eAA`, { reason: 'CHARACTER', index: 5 }],
  ['BASE64URL', `${S64}Q`, { reason: 'LENGTH' }],
  ['BASE64URL', `${S64.slice(0, 6)}+${S64.slice(6)}AAA`, { reason: 'CHARACTER', index: 6 }],
  ['BASE64URL', `${S64.slice(0, 9)}===${S64.slice(9)}A`, { reason: 'PADDING', index: 9 }],
  ['BASE64URL', `${S64.slice(0, 6)}==${S64.slice(6)}AA`, { reason: 'TRAILING', index: 8 }],
  ['BASE32', `${S32}A`, { reason: 'LENGTH' }],
  ['BASE32', `${S32.slice(0, 4)}a${S32.slice(4)}AAAAAAA`, { reason: 'CHARACTER', index: 4 }],
  ['BASE32', `${S32.slice(0, 4)}=${S32.slice(4)}AAAAAAA`, { reason: 'CHARACTER', index: 4 }],
  ['BASE32', `${S32}${S32.slice(0, 6)}==`, { reason: 'PADDING', index: 14 }],
  ['BASE16', `${S16}0`, { reason: 'LENGTH' }],
  ['BASE16', `${S16.slice(0, 6)}g${S16.slice(6)}0`, { reason: 'CHARACTER', index: 6 }],
  ['BASE16', `${S16.slice(0, 6)}=${S16.slice(6)}0`, { reason: 'CHARACTER', index: 6 }],
  // GRINNING FACE, one character of two UTF-16 units.
  ['BASE16', `${S16.slice(0, 6)}\u{1f600}${S16.slice(6)}0`, { reason: 'CHARACTER', index: 6 }],
];

/** The keys of a refusal as data and of the error that states it, by what refused the text. */
function keysOf(refusal: BytesRefusal): { data: string[]; error: string[] } {
  if ('constraint' in refusal) {
    return {
      data: ['bound', 'constraint', 'count'],
      error: ['bound', 'constraint', 'count', 'name'],
    };
  }
  return refusal.index === undefined
    ? { data: ['reason'], error: ['name', 'reason'] }
    : { data: ['index', 'reason'], error: ['index', 'name', 'reason'] };
}

function expectHoldsNothing(
  secret: string,
  read: () => unknown,
  refusal: BytesRefusal | undefined,
  expected: BytesRefusal,
): Error {
  expect(refusal).toEqual(expected);
  const data = refusal ?? expected;
  const keys = keysOf(expected);
  expect(Object.keys(data).sort()).toEqual(keys.data);
  expectNothingOf(secret, Object.values(data).map(String));

  const error = thrown(read);
  expect(error).toBeInstanceOf('constraint' in expected ? BytesConstraintError : BytesSyntaxError);
  expect(Object.keys(error).sort()).toEqual(keys.error);
  expect('cause' in error).toBe(false);
  expectNothingOf(secret, said(error));
  // Printable ASCII alone: nothing of the text breaks or reorders the line it is logged on.
  expect(error.message).toMatch(/^[ -~]+$/);
  return error;
}

describe('a refused text', () => {
  it.each(REFUSED)('in %s, %j, holds nothing of it', (encoding, text, expected) => {
    const secret = SECRET[encoding];
    expect(tryParseBytes(text, encoding)).toBeUndefined();
    expect(isValidBytes(text, encoding)).toBe(false);
    const bare = expectHoldsNothing(
      secret,
      () => parseBytes(text, encoding),
      bytesRefusal(text, encoding),
      expected,
    );
    const parser = bytesParser(encoding, { minLength: 1, maxLength: 64 });
    const made = expectHoldsNothing(
      secret,
      () => parser.parse(text),
      parser.refusal(text),
      expected,
    );
    expect(made.message).toBe(bare.message);
  });

  it('says the same of every text refused alike', () => {
    const random = seeded(4648);
    const messages = new Map<string, Set<string>>();
    let refused = 0;
    for (let n = 0; n < 20000; n++) {
      const encoding = (['BASE64', 'BASE64URL', 'BASE32', 'BASE16'] as const)[below(random, 4)];
      if (encoding === undefined) continue;
      const text = drawnText(random, below(random, 13), POOL);
      const refusal = bytesRefusal(text, encoding);
      if (refusal === undefined) continue;
      refused++;
      const key = `${encoding} ${JSON.stringify(refusal)} ${String(codePointLength(text))}`;
      const seen = messages.get(key) ?? new Set<string>();
      seen.add(thrown(() => parseBytes(text, encoding)).message);
      messages.set(key, seen);
    }
    expect(refused).toBeGreaterThan(15000);
    expect(messages.size).toBeLessThan(refused / 10);
    for (const [key, seen] of messages) expect([...seen], key).toHaveLength(1);
  });
});

describe('a refused number of octets', () => {
  const text = `${S64}${S64}`;

  it.each([
    [
      { minLength: 100 },
      { constraint: 'MIN_LENGTH', count: 18, bound: 100 },
      '18 octets are fewer than minLength 100',
    ],
    [
      { maxLength: 4 },
      { constraint: 'MAX_LENGTH', count: 18, bound: 4 },
      '18 octets are more than maxLength 4',
    ],
    [{ length: 32 }, { constraint: 'LENGTH', count: 18, bound: 32 }, '18 octets are not length 32'],
  ] as const)('by %j holds nothing of the text', (options, expected, message) => {
    const parser = bytesParser('BASE64', options);
    const error = expectHoldsNothing(S64, () => parser.parse(text), parser.refusal(text), expected);
    expect(error.message).toBe(message);
    // The text need not be of the encoding: its number is judged first.
    const broken = `${text.slice(0, 7)}!${text.slice(8)}`;
    expectHoldsNothing(S64, () => parser.parse(broken), parser.refusal(broken), expected);
  });

  it('past the default bound holds nothing of the text', () => {
    const long = S64.repeat(16777216 / 9 + 1);
    const expected = { constraint: 'MAX_LENGTH', count: 16777224, bound: 16777216 } as const;
    const error = expectHoldsNothing(
      S64,
      () => parseBytes(long, 'BASE64'),
      bytesRefusal(long, 'BASE64'),
      expected,
    );
    expect(error.message).toBe('16777224 octets are more than maxLength 16777216');
  });
});

describe('an error of a call that cannot be answered', () => {
  const calls: readonly (readonly [string, () => unknown])[] = [
    ['parseBytes of a text that is no string', () => parseBytes([S64] as never, 'BASE64')],
    ['parseBytes in no encoding', () => parseBytes(S64, S64 as BytesEncoding)],
    ['bytesRefusal of a text that is no string', () => bytesRefusal([S64] as never, 'BASE64')],
    ['bytesText of octets that are no Uint8Array', () => bytesText([S64] as never, 'BASE64')],
    ['bytesParser of options that admit nothing', () => bytesParser('BASE64', { length: -1 })],
    ['bytesParser of options that are no integer', () => bytesParser('BASE64', { length: 0.5 })],
    ['bytesOptionViolations of no object', () => bytesOptionViolations(S64)],
    ['a parser of a text that is no string', () => bytesParser('BASE16').parse([S64] as never)],
  ];

  it.each(calls)('of %s holds nothing of what it was given, and no cause', (_name, call) => {
    const error = thrown(call);
    expect(error.constructor === TypeError || error.constructor === RangeError).toBe(true);
    expect('cause' in error).toBe(false);
    expectNothingOf(S64, said(error));
  });
});
