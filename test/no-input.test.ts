import { codePointLength } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  bytesFormat,
  bytesOptionViolations,
  BytesConstraintError,
  BytesSyntaxError,
  type BytesEncoding,
} from '../src/index.js';
import {
  below,
  drawnText,
  formatOf,
  POOL,
  refusalOf,
  seeded,
  type Stated,
  stated,
} from './support.js';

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
const REFUSED: readonly (readonly [BytesEncoding, string, Stated])[] = [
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
function keysOf(refusal: Stated): { data: string[]; error: string[] } {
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
  refusal: Stated | undefined,
  expected: Stated,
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
    expect(formatOf(encoding).tryRead(text)).toBeUndefined();
    expect(formatOf(encoding).isValid(text)).toBe(false);
    const bare = expectHoldsNothing(
      secret,
      () => formatOf(encoding).read(text),
      refusalOf(formatOf(encoding), text),
      expected,
    );
    const format = bytesFormat({ encoding: encoding, minLength: 1, maxLength: 64 });
    const made = expectHoldsNothing(
      secret,
      () => format.read(text),
      refusalOf(format, text),
      expected,
    );
    expect(made.message).toBe(bare.message);
    for (const run of [
      () => format.readString(text),
      () => format.readValue(text, () => 0),
      () => format.writeString(text),
    ]) {
      expect(expectHoldsNothing(secret, run, stated(run), expected).message).toBe(bare.message);
    }
    const larger = `${secret}${text}${secret}`;
    const ranged = (): unknown => format.read(larger, secret.length, secret.length + text.length);
    const shifted =
      'index' in expected ? { ...expected, index: expected.index + secret.length } : expected;
    expectHoldsNothing(secret, ranged, stated(ranged), shifted);
  });

  it('under allowMissingPadding, holds nothing of it', () => {
    const format = bytesFormat({ allowMissingPadding: true });
    for (const [text, expected] of [
      [`${S64}T`, { reason: 'LENGTH' }],
      [`${S64}T=`, { reason: 'PADDING', index: 13 }],
      [`${S64}TQ===`, { reason: 'TRAILING', index: 16 }],
      [`${S64}TQ=A`, { reason: 'PADDING', index: 14 }],
    ] as const) {
      expectHoldsNothing(S64, () => format.read(text), refusalOf(format, text), expected);
      const write = (): unknown => format.writeString(text);
      expectHoldsNothing(S64, write, stated(write), expected);
    }
  });

  it('says the same of every text refused alike', () => {
    const random = seeded(4648);
    const messages = new Map<string, Set<string>>();
    let refused = 0;
    for (let n = 0; n < 20000; n++) {
      const encoding = (['BASE64', 'BASE64URL', 'BASE32', 'BASE16'] as const)[below(random, 4)];
      if (encoding === undefined) continue;
      const text = drawnText(random, below(random, 13), POOL);
      const refusal = refusalOf(formatOf(encoding), text);
      if (refusal === undefined) continue;
      refused++;
      const key = `${encoding} ${JSON.stringify(refusal)} ${String(codePointLength(text))}`;
      const seen = messages.get(key) ?? new Set<string>();
      seen.add(thrown(() => formatOf(encoding).read(text)).message);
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
    const format = bytesFormat({ encoding: 'BASE64', ...options });
    const error = expectHoldsNothing(
      S64,
      () => format.read(text),
      refusalOf(format, text),
      expected,
    );
    expect(error.message).toBe(message);
    // The text need not be of the encoding: its number is judged first.
    const broken = `${text.slice(0, 7)}!${text.slice(8)}`;
    expectHoldsNothing(S64, () => format.read(broken), refusalOf(format, broken), expected);
  });

  it('written holds nothing of the octets', () => {
    const octets = formatOf('BASE64').read(`${S64}${S64}`);
    const format = bytesFormat({ maxLength: 4 });
    const expected = { constraint: 'MAX_LENGTH', count: 18, bound: 4 } as const;
    for (const run of [
      () => format.write(octets),
      () => format.writeParts(octets, 0, octets.length),
    ]) {
      const error = expectHoldsNothing(S64, run, stated(run), expected);
      expect(error.message).toBe('18 octets are more than maxLength 4');
      const shown = Array.from(octets, (octet) => octet.toString(16).padStart(2, '0')).join('');
      expectNothingOf(shown, said(error));
    }
  });

  it('past the default bound holds nothing of the text', () => {
    const long = S64.repeat(16777216 / 9 + 1);
    const expected = { constraint: 'MAX_LENGTH', count: 16777224, bound: 16777216 } as const;
    const error = expectHoldsNothing(
      S64,
      () => formatOf('BASE64').read(long),
      refusalOf(formatOf('BASE64'), long),
      expected,
    );
    expect(error.message).toBe('16777224 octets are more than maxLength 16777216');
  });
});

describe('an error of a call that cannot be answered', () => {
  const calls: readonly (readonly [string, () => unknown])[] = [
    ['a read of a text that is no string', () => formatOf('BASE64').read([S64] as never)],
    ['a format in no encoding', () => bytesFormat({ encoding: S64 as BytesEncoding })],
    [
      'a read of the text as given that is no string',
      () => formatOf('BASE64').readString([S64] as never),
    ],
    ['a write of octets that are no Uint8Array', () => formatOf('BASE64').write([S64] as never)],
    ['a write of a text that is no string', () => formatOf('BASE64').writeString([S64] as never)],
    ['a read of a range that is none', () => formatOf('BASE64').read(S64, 0, S64.length + 1)],
    [
      'a read with a value function that is none',
      () => formatOf('BASE64').readValue(S64, S64 as never),
    ],
    [
      'a format of options that admit nothing',
      () => bytesFormat({ encoding: 'BASE64', length: -1 }),
    ],
    [
      'a format of options that are no integer',
      () => bytesFormat({ encoding: 'BASE64', length: 0.5 }),
    ],
    [
      'a format of allowMissingPadding that is no boolean',
      () => bytesFormat({ allowMissingPadding: S64 as never }),
    ],
    ['bytesOptionViolations of no object', () => bytesOptionViolations(S64)],
  ];

  it.each(calls)('of %s holds nothing of what it was given, and no cause', (_name, call) => {
    const error = thrown(call);
    expect(error.constructor === TypeError || error.constructor === RangeError).toBe(true);
    expect('cause' in error).toBe(false);
    expectNothingOf(S64, said(error));
  });
});
