import { describe, expect, it } from 'vitest';
import { bytesFormat, STANDARD_BYTES_FORMAT } from '../src/index.js';
import { ALPHABET, below, characters, drawnText, hex, outcome, seeded } from './support.js';

/**
 * `allowMissingPadding`: base64 and base64url whose last quantum is short of its padding are read
 * as their padded quantum, as RFC 9651 section 4.2.7 and RFC 7515 read them, and every other text
 * as without it (ltr8-io/ltr8-bytes#55).
 */

const LENIENT = bytesFormat({ allowMissingPadding: true });
const LENIENT_URL = bytesFormat({ encoding: 'BASE64URL', allowMissingPadding: true });

describe('a text whose padding is left off', () => {
  // The hub's table of what a text answers after the whole quantum `TWFu`, unset and set.
  const TABLE: readonly (readonly [string, string, string])[] = [
    ['TWFu', '4d616e', '4d616e'],
    ['TWFu=', 'LENGTH', 'PADDING 4'],
    ['TWFu==', 'LENGTH', 'PADDING 4'],
    ['TWFu===', 'LENGTH', 'PADDING 4'],
    ['TWFuT', 'LENGTH', 'LENGTH'],
    ['TWFuT=', 'LENGTH', 'PADDING 5'],
    ['TWFuT==', 'LENGTH', 'PADDING 5'],
    ['TWFuT===', 'PADDING 5', 'PADDING 5'],
    ['TWFuTQ', 'LENGTH', '4d616e4d'],
    ['TWFuTQ=', 'LENGTH', '4d616e4d'],
    ['TWFuTQ==', '4d616e4d', '4d616e4d'],
    ['TWFuTQ===', 'LENGTH', 'TRAILING 8'],
    ['TWFuTR', 'LENGTH', '4d616e4d'],
    ['TWFuTR=', 'LENGTH', '4d616e4d'],
    ['TWFuTR==', '4d616e4d', '4d616e4d'],
    ['TWFuTWE', 'LENGTH', '4d616e4d61'],
    ['TWFuTWE=', '4d616e4d61', '4d616e4d61'],
    ['TWFuTWE==', 'LENGTH', 'TRAILING 8'],
    ['TWFuTWE===', 'LENGTH', 'TRAILING 8'],
    ['TWFuTWF', 'LENGTH', '4d616e4d61'],
    ['TWFuTWF=', '4d616e4d61', '4d616e4d61'],
    ['TWFuTQ=A', 'PADDING 6', 'PADDING 6'],
    ['TWFuTQ=$', 'PADDING 6', 'PADDING 6'],
    ['TWFuTWE=TWFu', 'TRAILING 8', 'TRAILING 8'],
    ['TWFu$', 'LENGTH', 'LENGTH'],
    ['TWFu$=', 'LENGTH', 'CHARACTER 4'],
    ['TWFuT$', 'LENGTH', 'CHARACTER 5'],
    ['$WFuT', 'LENGTH', 'LENGTH'],
    ['$WFuTQ', 'LENGTH', 'CHARACTER 0'],
  ];

  it.each(TABLE)('%j is %s unset and %s set', (text, unset, set) => {
    expect(outcome(() => STANDARD_BYTES_FORMAT.read(text))).toBe(unset);
    expect(outcome(() => LENIENT.read(text))).toBe(set);
    const url = text.replaceAll('+', '-').replaceAll('/', '_');
    expect(outcome(() => LENIENT_URL.read(url))).toBe(set);
    const read = !/^[A-Z]/u.test(set);
    expect(LENIENT.isValid(text)).toBe(read);
    expect(LENIENT.tryRead(text) === undefined).toBe(!read);
    expect(outcome(() => LENIENT.readString(text))).toBe(read ? text : set);
    expect(outcome(() => LENIENT.writeString(text))).toBe(read ? text : set);
  });

  it('is read as RFC 9651 reads a Byte Sequence, unpadded and partly padded', () => {
    expect(hex(LENIENT.read('aGVsbG8'))).toBe('68656c6c6f');
    expect(hex(LENIENT.read('aGVsbG8='))).toBe('68656c6c6f');
    expect(hex(LENIENT.read('uuueGVsbG8='))).toBe(hex(STANDARD_BYTES_FORMAT.read('uuueGVsbG8==')));
    expect(hex(LENIENT.read(''))).toBe('');
    expect(outcome(() => LENIENT.read('T'))).toBe('LENGTH');
    expect(outcome(() => LENIENT.read('T='))).toBe('PADDING 1');
  });

  it('is written padded, always', () => {
    expect(LENIENT.write(LENIENT.read('TQ'))).toBe('TQ==');
    expect(LENIENT.write(LENIENT.read('TWE'))).toBe('TWE=');
    expect(LENIENT_URL.write(Uint8Array.of(0xfb, 0xff))).toBe('-_8=');
  });

  it('is counted for the options as without it, from its size less the = that end it', () => {
    expect(outcome(() => bytesFormat({ allowMissingPadding: true, length: 1 }).read('TQ'))).toBe(
      '4d',
    );
    expect(outcome(() => bytesFormat({ allowMissingPadding: true, length: 2 }).read('TQ='))).toBe(
      'LENGTH of 1',
    );
    expect(
      outcome(() => bytesFormat({ allowMissingPadding: true, maxLength: 1 }).read('TWE')),
    ).toBe('MAX_LENGTH of 2');
    // The count is judged before the form, so a text refused for its form may be refused for it.
    expect(
      outcome(() => bytesFormat({ allowMissingPadding: true, maxLength: 2 }).read('TWFu=')),
    ).toBe('MAX_LENGTH of 3');
  });

  /**
   * Drawn texts of the alphabet and `=`: set, a text is read exactly where it, or it with one or
   * two `=` added, is read unset, to the same octets; and every text read unset is read set alike.
   */
  it('reads what padding added makes a text of the encoding, and refuses the rest', () => {
    const random = seeded(9651);
    const pool = [...characters(ALPHABET.BASE64), '=', '=', '='];
    let read = 0;
    for (let n = 0; n < 30_000; n++) {
      const text = drawnText(random, below(random, 14), pool);
      const strict = STANDARD_BYTES_FORMAT.tryRead(text);
      const lenient = LENIENT.tryRead(text);
      if (strict !== undefined) {
        expect(lenient === undefined ? undefined : hex(lenient), text).toBe(hex(strict));
      }
      const padded = [text, `${text}=`, `${text}==`]
        .map((each) => STANDARD_BYTES_FORMAT.tryRead(each))
        .find((each) => each !== undefined);
      // `=` is added only to a text whose last quantum is short and not yet padded twice.
      const shortAndNotTwice = text.length % 4 !== 0 && !text.endsWith('==');
      const expected = strict ?? (shortAndNotTwice ? padded : undefined);
      expect(lenient === undefined ? undefined : hex(lenient), text).toBe(
        expected === undefined ? undefined : hex(expected),
      );
      if (lenient !== undefined) read++;
    }
    expect(read).toBeGreaterThan(1000);
  });
});
