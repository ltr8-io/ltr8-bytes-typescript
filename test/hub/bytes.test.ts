import { describe, expect, it } from 'vitest';

import {
  BytesConstraintError,
  BYTES_ENCODINGS,
  BytesSyntaxError,
  type BytesFormat,
} from '../../src/index.js';
import {
  asStated,
  callerFormat,
  bytesAdapter,
  CallerRefusal,
  COUNTS,
  DECLARED,
  ENCODINGS,
  type Handing,
  optionsOf,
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
// The port declares octets alone, as the hub's docs/differences.md states.
describeReaderProofs(bytesAdapter(), DECLARED);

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
  // Each plant below fails by one comparison of the reader alone: a PADDING case of ASCII whose
  // index moved by one still stands on a character of the text, so it fails on the index and not
  // on a place outside the text.
  const padding = () =>
    first(
      (o) =>
        o.format === 'base64' &&
        o.refused?.reason === 'PADDING' &&
        o.input !== undefined &&
        /^[\x21-\x7e]*$/u.test(o.input) &&
        (o.refused.index ?? 0) + 1 < o.input.length,
    );
  const lengthCase = () => first((o) => o.format === 'base32' && o.refused?.reason === 'LENGTH');
  const ofMaximum = () =>
    first(
      (o) =>
        o.format === 'base64' &&
        ofLength(o) &&
        o.input !== undefined &&
        o.input.length !== o.refused?.count,
    );
  const maximum = (c: HubCase) => {
    const set = c.options?.max_length;
    return typeof set === 'number' ? set : 16_777_216;
  };
  const constraint = (name: string, count: number, bound: number) => () =>
    new BytesConstraintError(name as never, count, bound);
  const withFigure = <E extends object>(error: E, figure: object): E =>
    Object.assign(error, figure);

  it('passes a syntax refusal as the library gives it', () => {
    expect(
      planted(
        padding(),
        'read',
        rewritten((e) => e),
      ),
    ).toEqual([]);
  });

  it('fails a read refused for another reason', () => {
    expect(
      planted(
        padding(),
        'read',
        rewritten((e) => syntax('CHARACTER', e.index)),
      ),
    ).not.toEqual([]);
  });

  it('fails a read refused at another index, on a character of the text', () => {
    expect(
      planted(
        padding(),
        'read',
        rewritten((e) => syntax('PADDING', (e.index ?? 0) + 1)),
      ),
    ).not.toEqual([]);
  });

  it('fails a read refused with no index where one is due', () => {
    expect(
      planted(
        padding(),
        'read',
        rewritten(() => syntax('PADDING', undefined)),
      ),
    ).not.toEqual([]);
  });

  it('fails a read refused with an index where none is due', () => {
    expect(
      planted(
        lengthCase(),
        'read',
        rewritten(() => syntax('LENGTH', 0)),
      ),
    ).not.toEqual([]);
  });

  it('fails a syntax refusal that carries a count', () => {
    expect(
      planted(
        lengthCase(),
        'read',
        rewritten((e) => withFigure(e, { count: 1 })),
      ),
    ).not.toEqual([]);
  });

  // A constraint of the reason's own name, at its index and with no figure else, so that the kind
  // alone parts it from the case's.
  it('fails a read refused as a constraint where the case states a reason', () => {
    expect(
      planted(
        padding(),
        'read',
        rewritten((e) =>
          withFigure(constraint('PADDING', 1, 1)(), {
            index: e.index,
            count: undefined,
            bound: undefined,
          }),
        ),
      ),
    ).not.toEqual([]);
  });

  it('passes a refusal for a length as the library gives it', () => {
    const c = ofMaximum();
    const count = c.refused?.count ?? 0;
    expect(planted(c, 'read', refusing(constraint('MAX_LENGTH', count, maximum(c))))).toEqual([]);
  });

  it('fails a refusal for a length of another count', () => {
    const c = ofMaximum();
    const count = c.refused?.count ?? 0;
    expect(
      planted(c, 'read', refusing(constraint('MAX_LENGTH', count + 1, maximum(c)))),
    ).not.toEqual([]);
  });

  it("fails a refusal for a length that counts the text's UTF-16 units", () => {
    const c = ofMaximum();
    expect(
      planted(c, 'read', refusing(constraint('MAX_LENGTH', c.input?.length ?? 0, maximum(c)))),
    ).not.toEqual([]);
  });

  it('fails a refusal for a length of another bound', () => {
    const c = ofMaximum();
    const count = c.refused?.count ?? 0;
    expect(
      planted(c, 'read', refusing(constraint('MAX_LENGTH', count, maximum(c) + 1))),
    ).not.toEqual([]);
  });

  it('fails a refusal for a length of another constraint', () => {
    const c = ofMaximum();
    const count = c.refused?.count ?? 0;
    expect(planted(c, 'read', refusing(constraint('LENGTH', count, maximum(c))))).not.toEqual([]);
  });

  it('fails a refusal for a length that carries an index', () => {
    const c = ofMaximum();
    const count = c.refused?.count ?? 0;
    expect(
      planted(
        c,
        'read',
        refusing(() => withFigure(constraint('MAX_LENGTH', count, maximum(c))(), { index: 0 })),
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
                caller: 'write',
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

  // The README states in prose which reasons base32 and base16 give, and its table of reasons has
  // no column of formats, so the reader does not hold each format's reasons to it.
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
    const read = callerFormat({ maxLength: 0 }) as BytesFormat;
    expect(refusal(read, (f) => f.read('TQ=='))).toEqual({
      kind: 'constraint',
      name: 'MAX_LENGTH',
      count: 1,
      bound: 0,
      caller: 'read',
      handed: { text: 'TQ==', from: 0, to: 4, format: read },
    });
    expect(refusal(read, (f) => f.write(Uint8Array.of(1)))).toEqual({
      kind: 'constraint',
      name: 'MAX_LENGTH',
      count: 1,
      bound: 0,
      caller: 'write',
    });
    const syntax = callerFormat({}) as BytesFormat;
    expect(refusal(syntax, (f) => f.read('$TW$=$', 1, 5))).toEqual({
      kind: 'syntax',
      name: 'CHARACTER',
      index: 3,
      caller: 'read',
      handed: { text: '$TW$=$', from: 1, to: 5, format: syntax },
    });
    expect(refusal(syntax, (f) => f.writeString('TW$='))).toEqual({
      kind: 'syntax',
      name: 'CHARACTER',
      index: 2,
      caller: 'write',
    });
    expect(refusal(syntax, (f) => f.writeString('TQ='))).toEqual({
      kind: 'syntax',
      name: 'LENGTH',
      caller: 'write',
    });
  });

  it("fails a case where the library hands a write's refusal another format or text", () => {
    if (HUB === undefined) return;
    /** Whether `entry` of the format with the reader's refusals was failed for `what`. */
    const said = (handing: Handing, c: HubCase, entry: string, what: string): boolean =>
      judgeCase({ ...HUB, adapter: bytesAdapter(handing) }, c).some((line) =>
        line.includes(
          `reader's refusals.${entry} refused with syntax the refusal was handed ${what}`,
        ),
      );
    const syntax = first((o) => o.input !== undefined && o.refused?.reason === 'CHARACTER');
    const written = first((o) => o.value !== undefined && o.refused?.constraint !== undefined);
    expect(said('another format', written, 'write', 'another format')).toBe(true);
    expect(said('another format', syntax, 'writeString', 'another format')).toBe(true);
    expect(said('another written text', syntax, 'writeString', 'another text')).toBe(true);
    for (const c of [syntax, written]) expect(judgeCase(HUB, c)).toEqual([]);
  });

  it('states the octets a value function is handed between from and to alone', () => {
    expect(asStated(Uint8Array.of(1, 2, 3, 4), 1, 3)).toBe('0203');
  });
});

describe.skipIf(HUB === undefined)("the formats, as the README's tables state them", () => {
  it('are the four encodings of the library, each mapped once', () => {
    expect(Object.values(ENCODINGS)).toEqual([...BYTES_ENCODINGS]);
    expect(Object.keys(ENCODINGS).sort()).toEqual(Object.keys(HUB?.formats ?? {}).sort());
  });
});
