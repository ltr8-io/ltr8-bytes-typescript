import { describe, expect, it } from 'vitest';
import {
  BYTES_ENCODINGS,
  BytesConstraintError,
  bytesParser,
  bytesRefusal,
  type BytesRefusal,
  BytesSyntaxError,
  isValidBytes,
  parseBytes,
} from '../src/index.js';
import { ALPHABET, below, characters, drawnText, POOL, seeded, shown } from './support.js';

/**
 * A refusal answered as data is the refusal thrown: the same reason and index, or the same
 * constraint, count and bound, and nothing of a text that is read.
 */

/** What a raising read threw, as the data a refusal function answers, or `undefined` if it read. */
function thrownBy(read: () => unknown): BytesRefusal | undefined {
  try {
    read();
  } catch (e) {
    if (e instanceof BytesSyntaxError) {
      return 'index' in e ? { reason: e.reason, index: e.index } : { reason: e.reason };
    }
    if (e instanceof BytesConstraintError) {
      return 'bound' in e
        ? { constraint: e.constraint, count: e.count, bound: e.bound }
        : { constraint: e.constraint, count: e.count };
    }
    throw e;
  }
  return undefined;
}

/** Texts near each encoding's own: mostly its alphabet and padding, with what is not of it. */
function texts(seed: number, count: number): string[] {
  const random = seeded(seed);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const encoding = BYTES_ENCODINGS[below(random, BYTES_ENCODINGS.length)] ?? 'BASE64';
    const pool = below(random, 3) === 0 ? POOL : [...characters(ALPHABET[encoding]), '=', '='];
    out.push(drawnText(random, below(random, 18), pool));
  }
  return out;
}

describe('bytesRefusal', () => {
  it('answers what parseBytes throws, and nothing where it reads', () => {
    for (const text of texts(1, 20000)) {
      for (const encoding of BYTES_ENCODINGS) {
        const answered = bytesRefusal(text, encoding);
        expect(answered, `${encoding} ${shown(text)}`).toEqual(
          thrownBy(() => parseBytes(text, encoding)),
        );
        expect(answered === undefined, `${encoding} ${shown(text)}`).toBe(
          isValidBytes(text, encoding),
        );
      }
    }
  });

  it('has an index only where the reason names a position', () => {
    const length = bytesRefusal('TWE', 'BASE64');
    const character = bytesRefusal('TW$=', 'BASE64');
    expect(length).toEqual({ reason: 'LENGTH' });
    expect(length !== undefined && 'index' in length).toBe(false);
    expect(character).toEqual({ reason: 'CHARACTER', index: 2 });
  });

  it('counts an index in UTF-16 units, as the error does', () => {
    expect(bytesRefusal('\u{1f600}AAAAA==', 'BASE32')).toEqual({ reason: 'PADDING', index: 7 });
  });

  it('answers frozen data', () => {
    for (const text of ['TWE', 'TW$=', '=AAA', 'TQ==x']) {
      expect(Object.isFrozen(bytesRefusal(text, 'BASE64')), text).toBe(true);
    }
  });

  it('throws a TypeError for what is no text or no encoding, as parseBytes does', () => {
    expect(() => bytesRefusal(42 as unknown as string, 'BASE64')).toThrow(TypeError);
    expect(() => bytesRefusal('TQ==', 'BASE58' as unknown as 'BASE64')).toThrow(TypeError);
  });
});

describe("a parser's refusal", () => {
  const PARSERS = BYTES_ENCODINGS.flatMap((encoding) => [
    bytesParser(encoding),
    bytesParser(encoding, { minLength: 2 }),
    bytesParser(encoding, { maxLength: 3 }),
    bytesParser(encoding, { length: 4 }),
    bytesParser(encoding, { minLength: 1, maxLength: 5, length: 3 }),
  ]);

  it('answers what parse throws, and nothing where it reads', () => {
    for (const text of texts(2, 2000)) {
      for (const parser of PARSERS) {
        const named = `${parser.encoding} ${JSON.stringify(parser.options)} ${shown(text)}`;
        const answered = parser.refusal(text);
        expect(answered, named).toEqual(thrownBy(() => parser.parse(text)));
        expect(answered === undefined, named).toBe(parser.isValid(text));
        expect(answered === undefined, named).toBe(parser.tryParse(text) !== undefined);
      }
    }
  });

  it('names the option, the count of octets its size gives, and the bound', () => {
    const refused = bytesParser('BASE16', { minLength: 3 }).refusal('00ff');
    expect(refused).toEqual({ constraint: 'MIN_LENGTH', count: 2, bound: 3 });
    expect(Object.isFrozen(refused)).toBe(true);
  });

  it('refuses a text not of the encoding for its count first', () => {
    const parser = bytesParser('BASE16', { minLength: 2 });
    expect(parser.refusal('0g')).toEqual({ constraint: 'MIN_LENGTH', count: 1, bound: 2 });
    expect(parser.refusal('0g00')).toEqual({ reason: 'CHARACTER', index: 1 });
  });

  // Six characters of three bytes of UTF-8 each are three octets by their code points, not nine.
  it('counts the size of a text beyond ASCII in code points, not bytes of UTF-8', () => {
    const text = '\u0800'.repeat(6);
    expect(bytesParser('BASE16', { maxLength: 3 }).refusal(text)).toEqual({
      reason: 'CHARACTER',
      index: 0,
    });
    expect(bytesParser('BASE16', { maxLength: 2 }).refusal(text)).toEqual({
      constraint: 'MAX_LENGTH',
      count: 3,
      bound: 2,
    });
    expect(bytesParser('BASE16', { length: 1 }).refusal('\u{10000}\ud800')).toEqual({
      reason: 'CHARACTER',
      index: 0,
    });
  });

  it('throws a TypeError for what is no text', () => {
    expect(() => bytesParser('BASE64').refusal(null as unknown as string)).toThrow(TypeError);
  });
});
