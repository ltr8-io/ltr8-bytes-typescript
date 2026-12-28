import { describe, expect, it } from 'vitest';

import {
  BytesConstraintError,
  bytesFormat,
  BytesSyntaxError,
  type BytesFormat,
} from '../../src/index.js';
import {
  asStated,
  bytesAdapter,
  CallerRefusal,
  COUNTS,
  ENCODINGS,
  optionsOf,
  READ,
  WRITE,
} from './bytes.js';
import {
  describeHubSuite,
  describeReaderProofs,
  type Hub,
  hubCases,
  type HubCase,
  judgeCase,
  openHub,
  plantedAdapter,
  withMember,
} from './suite.js';

/**
 * ltr8-bytes's stated cases, judged by the shared reader through this port's adapter; the reader's
 * proofs over them; and the answers of this library planted wrong, each failing a case.
 */

describeHubSuite(bytesAdapter());
describeHubSuite({ ...bytesAdapter(), counts: { ...COUNTS, run: COUNTS.run - 1 } }, true);
describeReaderProofs(bytesAdapter());

const SUITE = hubCases('ltr8-bytes');
const OPENED = 'directory' in SUITE ? openHub(bytesAdapter(), SUITE.directory) : undefined;
const HUB: Hub | undefined = OPENED === undefined || 'faults' in OPENED ? undefined : OPENED;
const ALL: readonly HubCase[] = HUB?.suite.files.flatMap((file) => file.cases) ?? [];

/** The first case of the suite that `fits`, which the reader passes as the library answers. */
function first(fits: (c: HubCase) => boolean): HubCase {
  const found = ALL.find(fits);
  if (found === undefined || HUB === undefined) throw new Error('the suite holds no such case');
  expect(judgeCase(HUB, found), found.id).toEqual([]);
  return found;
}

type Member = (...args: unknown[]) => unknown;

/** What the reader finds in `c` where `member` of its formats answers as `planted`. */
function planted(
  c: HubCase,
  member: string,
  plant: (original: Member, caller: boolean) => Member,
): readonly string[] {
  if (HUB === undefined) return [];
  const adapter = plantedAdapter(HUB.adapter, c.format, (made, caller) =>
    withMember(made, member, (original) => plant(original, caller)),
  );
  return judgeCase({ ...HUB, adapter }, c);
}

/**
 * A member of a format with the library's refusals that throws `thrown` where the library refuses,
 * and answers as it does elsewhere; of a format with the reader's, the library's own.
 */
function refusing(thrown: () => unknown): (original: Member, caller?: boolean) => Member {
  return (original, caller = false) =>
    (...args) => {
      if (caller) return original(...args);
      try {
        return original(...args);
      } catch {
        throw thrown();
      }
    };
}

/** A syntax refusal of base64 for `reason` at `index`. */
function syntax(reason: string, index: number | undefined): BytesSyntaxError {
  return new BytesSyntaxError('BASE64', reason as never, index, '');
}

/**
 * A member of a format with the library's refusals that throws what `wrong` makes of the
 * library's syntax refusal, and answers as it does elsewhere; of a format with the reader's, the
 * library's own.
 */
function rewritten(
  wrong: (thrown: BytesSyntaxError) => unknown,
): (original: Member, caller?: boolean) => Member {
  return (original, caller = false) =>
    (...args) => {
      if (caller) return original(...args);
      try {
        return original(...args);
      } catch (thrown) {
        if (thrown instanceof BytesSyntaxError) throw wrong(thrown);
        throw thrown;
      }
    };
}

const accepted = (c: HubCase) =>
  c.input !== undefined && c.refused === undefined && c.written !== undefined;
const ofLength = (c: HubCase) =>
  c.input !== undefined && c.refused?.constraint === 'max_length' && c.refused.count !== undefined;

describe.skipIf(HUB === undefined)('the reader of ltr8-bytes, given a wrong answer', () => {
  it('fails a read refused for another reason, at another index, or of another kind', () => {
    const c = first((o) => o.format === 'base64' && o.refused?.reason === 'PADDING');
    expect(
      planted(
        c,
        'read',
        rewritten((e) => e),
      ),
    ).toEqual([]);
    expect(
      planted(
        c,
        'read',
        rewritten((e) => syntax('CHARACTER', e.index)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        rewritten((e) => syntax('PADDING', (e.index ?? 0) + 1)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        rewritten(() => syntax('PADDING', undefined)),
      ),
    ).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        rewritten(() => new BytesConstraintError('LENGTH', 1, 1)),
      ),
    ).not.toEqual([]);
    const length = first((o) => o.format === 'base32' && o.refused?.reason === 'LENGTH');
    expect(
      planted(
        length,
        'read',
        rewritten(() => syntax('LENGTH', 0)),
      ),
    ).not.toEqual([]);
  });

  it('fails a refusal for a length of another count, another unit or another bound', () => {
    const c = first(
      (o) =>
        o.format === 'base64' &&
        ofLength(o) &&
        o.input !== undefined &&
        o.input.length !== o.refused?.count,
    );
    const count = c.refused?.count ?? 0;
    const set = c.options?.max_length;
    const bound = typeof set === 'number' ? set : 16_777_216;
    const error = (n: number, b: number) => () => new BytesConstraintError('MAX_LENGTH', n, b);
    expect(planted(c, 'read', refusing(error(count, bound)))).toEqual([]);
    expect(planted(c, 'read', refusing(error(count + 1, bound)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(c.input?.length ?? 0, bound)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(count, bound + 1)))).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing(() => new BytesConstraintError('LENGTH', count, bound)),
      ),
    ).not.toEqual([]);
  });

  it('fails a write refused with another count, by the library or by the caller refusal', () => {
    const c = first(
      (o) =>
        o.format === 'base16' && o.refused?.constraint === 'min_length' && o.value !== undefined,
    );
    const count = c.refused?.count ?? 0;
    const set = c.options?.min_length;
    const bound = typeof set === 'number' ? set : 0;
    const text = first(
      (o) =>
        o.format === 'base16' && o.refused?.constraint === 'min_length' && o.input !== undefined,
    );
    const counted = text.refused?.count ?? 0;
    const minimum = text.options?.min_length;
    expect(
      planted(
        c,
        'write',
        refusing(() => new BytesConstraintError('MIN_LENGTH', count + 1, bound)),
      ),
    ).not.toEqual([]);
    const handed = (original: Member, caller: boolean): Member =>
      caller
        ? refusing(
            () =>
              new CallerRefusal({
                kind: 'constraint',
                name: 'MIN_LENGTH',
                count: count + 1,
                bound,
                caller: true,
              }),
          )(original)
        : original;
    expect(planted(c, 'writeParts', handed)).not.toEqual([]);
    const wrong = () =>
      new BytesConstraintError(
        'MIN_LENGTH',
        counted + 1,
        typeof minimum === 'number' ? minimum : 0,
      );
    expect(planted(text, 'writeString', refusing(wrong))).not.toEqual([]);
    expect(planted(text, 'isWritableString', () => () => true)).not.toEqual([]);
  });

  it('fails a value read, a text written and a check, each of one entry point alone', () => {
    const c = first((o) => o.format === 'base64url' && accepted(o) && o.accepted !== '');
    expect(planted(c, 'read', () => () => new Uint8Array(1))).not.toEqual([]);
    expect(planted(c, 'tryReadValue', () => () => '00')).not.toEqual([]);
    expect(planted(c, 'readString', () => () => 'AA')).not.toEqual([]);
    expect(planted(c, 'write', () => () => 'AA')).not.toEqual([]);
    expect(planted(c, 'writeParts', () => () => 'AA')).not.toEqual([]);
    expect(planted(c, 'isWritable', () => () => false)).not.toEqual([]);
    expect(planted(c, 'isWritableParts', () => () => false)).not.toEqual([]);
    expect(planted(c, 'writeString', () => (text) => `${String(text)}A`)).not.toEqual([]);
    expect(planted(c, 'isWritableString', () => () => false)).not.toEqual([]);
  });

  it('fails a write of parts that writes all its array, or from its start', () => {
    const c = first((o) => o.format === 'base16' && accepted(o) && o.accepted !== '');
    const whole =
      (original: Member): Member =>
      (octets) =>
        original(octets, 0, (octets as Uint8Array).length);
    const fromStart =
      (original: Member): Member =>
      (octets, from, to) =>
        original(octets, 0, (to as number) - (from as number));
    expect(planted(c, 'writeParts', whole)).not.toEqual([]);
    expect(planted(c, 'writeParts', fromStart)).not.toEqual([]);
  });

  it('fails a format that leaves allow_missing_padding out', () => {
    const c = first(
      (o) =>
        o.options?.allow_missing_padding === true &&
        accepted(o) &&
        o.input !== undefined &&
        !o.input.endsWith('=') &&
        o.input.length % 4 !== 0,
    );
    if (HUB === undefined) return;
    const fa = HUB.adapter.formats[c.format];
    if (fa === undefined) throw new Error('no such format');
    const { allow_missing_padding: _left, ...others } = c.options ?? {};
    const adapter = {
      ...HUB.adapter,
      formats: {
        ...HUB.adapter.formats,
        [c.format]: {
          ...fa,
          make: (_options: unknown, caller: boolean) => fa.make(others, caller),
        },
      },
    };
    expect(judgeCase({ ...HUB, adapter }, c)).not.toEqual([]);
  });
});

describe.skipIf(HUB === undefined)("the README's lists", () => {
  it('hold no limit, as this port has no limit kind', () => {
    expect(HUB?.readme.limits).toEqual([]);
  });

  it("are each format's reasons, as the suite states them, with an index or with none", () => {
    for (const [name, fa] of Object.entries(bytesAdapter().formats)) {
      const stated: Record<string, boolean> = {};
      for (const c of ALL) {
        const reason = c.refused?.reason;
        if (c.format === name && reason !== undefined)
          stated[reason] = c.refused?.index !== undefined;
      }
      expect(fa.listing.reasons, name).toEqual(stated);
    }
  });

  it('name the options this port maps, and no other', () => {
    expect(() => optionsOf('base64', { allow_missing_padding: true, length: 3 })).not.toThrow();
    expect(() => optionsOf('base64', { allow_leading_zeros: true })).toThrow(TypeError);
    expect(() => optionsOf('base58', {})).toThrow(TypeError);
  });
});

/** The error `run` throws. */
function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (thrown) {
    return thrown;
  }
  throw new Error('nothing was thrown');
}

describe("the adapter's own parts", () => {
  const refusal = (format: BytesFormat, run: (f: BytesFormat) => unknown) =>
    (thrownBy(() => run(format)) as CallerRefusal).refusal;

  it("hands the reader's refusals what the library gives them, and nothing else", () => {
    const read = bytesFormat({ maxLength: 0, readRefusal: READ, writeRefusal: WRITE });
    expect(refusal(read, (f) => f.read('TQ=='))).toEqual({
      kind: 'constraint',
      name: 'MAX_LENGTH',
      count: 1,
      bound: 0,
      caller: true,
    });
    expect(refusal(read, (f) => f.write(Uint8Array.of(1)))).toEqual({
      kind: 'constraint',
      name: 'MAX_LENGTH',
      count: 1,
      bound: 0,
      caller: true,
    });
    const syntax = bytesFormat({ readRefusal: READ, writeRefusal: WRITE });
    expect(refusal(syntax, (f) => f.read('TW$='))).toEqual({
      kind: 'syntax',
      name: 'CHARACTER',
      index: 2,
      caller: true,
    });
    expect(refusal(syntax, (f) => f.read('TQ='))).toEqual({
      kind: 'syntax',
      name: 'LENGTH',
      caller: true,
    });
    expect(refusal(syntax, (f) => f.writeString('TW$='))).toEqual({
      kind: 'syntax',
      name: 'CHARACTER',
      index: 2,
      caller: true,
    });
    expect(refusal(syntax, (f) => f.writeString('TQ='))).toEqual({
      kind: 'syntax',
      name: 'LENGTH',
      caller: true,
    });
  });

  it('takes a refusal of options as such, and no refusal of a text', () => {
    for (const fa of Object.values(bytesAdapter().formats)) {
      expect(fa.refusesOptions(thrownBy(() => fa.make({ length: -1 }, false)))).toBe(true);
      expect(fa.refusesOptions(new BytesConstraintError('LENGTH', 1, 2))).toBe(false);
      expect(fa.refusesOptions(new BytesSyntaxError('BASE64', 'LENGTH', undefined, ''))).toBe(
        false,
      );
      expect(fa.refusesOptions(new TypeError('options must be an object'))).toBe(false);
    }
  });

  it('states the octets a value function is handed between from and to alone', () => {
    expect(asStated(Uint8Array.of(1, 2, 3, 4), 1, 3)).toBe('0203');
  });

  it('reads a range from among characters that a read of the whole text refuses', () => {
    for (const [name, fa] of Object.entries(bytesAdapter().formats)) {
      const format = fa.make(undefined, false) as BytesFormat;
      const text = name === 'base16' ? '4d' : name === 'base32' ? 'JU======' : 'TQ==';
      const { before, after } = fa.around;
      expect(format.isValid(text), name).toBe(true);
      expect(
        format.isValid(`${before}${text}${after}`, before.length, before.length + text.length),
      ).toBe(true);
      expect(format.isValid(`${before}${text}`), name).toBe(false);
      expect(format.isValid(`${text}${after}`), name).toBe(false);
      expect(ENCODINGS[name], name).toBeDefined();
    }
  });
});
