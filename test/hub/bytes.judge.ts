import {
  BytesConstraintError,
  bytesFormat,
  bytesOptionViolations,
  BytesSyntaxError,
  STANDARD_BYTES_FORMAT,
  type BytesConstraint,
  type BytesEncoding,
  type BytesFormat,
  type BytesFormatOptions,
  type BytesReadRefusal,
  type BytesSyntaxReason,
  type BytesWriteRefusal,
} from '../../src/index.js';
import {
  base16,
  codePointIndex,
  codePointLength,
  type Declarations,
  describeThrown,
  type Format,
  type HubCase,
  judgeRead,
  octetsOf,
  outcomeOf,
  type SyntaxRefusal,
} from './suite.js';

/** The capabilities this port lacks, as the hub's `docs/differences.md` states them. */
export const LACKS: Declarations = {
  octets: 'every read takes a string, and none takes octets',
};

/**
 * The judge of ltr8-bytes' stated cases: each is asked of a format of the case's options, through
 * every read, quiet read and check of the whole text and of the text as a range of a larger one,
 * the read of the text as given and its write, the write of the octets read and by parts, and the
 * judges of the options. A refusal of the range is answered by a caller's refusal, which is held
 * to be handed the very text, the range and the format.
 */

const FORMAT: Format = {
  options: ['min_length', 'max_length', 'length', 'allow_missing_padding'],
  reasons: { LENGTH: false, CHARACTER: true, PADDING: true, TRAILING: true },
  constraints: ['min_length', 'max_length', 'length'],
  // Each is judged of a text of the encoding or not, by the octets its size gives.
  textConstraints: ['min_length', 'max_length', 'length'],
  writes: true,
};

const ENCODINGS: Readonly<Record<string, BytesEncoding>> = {
  base64: 'BASE64',
  base64url: 'BASE64URL',
  base32: 'BASE32',
  base16: 'BASE16',
};

/**
 * What stands before and after a text read as a range: a character beyond the Basic Multilingual
 * Plane, so that an index counted from the range or in code points is wrong, and a `=` at each
 * side of the range, which a read that looked past it would take for padding.
 */
const BEFORE = '\u{1f600}=';
const AFTER = '=\u{1f600}';

function optionsOf(c: HubCase): BytesFormatOptions {
  const read = (name: string): number | undefined => {
    const value = c.options?.[name];
    if (value !== undefined && typeof value !== 'number') {
      throw new TypeError(`the option ${name} is no integer`);
    }
    return value;
  };
  const length = read('length');
  const minLength = read('min_length');
  const maxLength = read('max_length');
  const allow = c.options?.allow_missing_padding;
  if (allow !== undefined && typeof allow !== 'boolean') {
    throw new TypeError('the option allow_missing_padding is no boolean');
  }
  return {
    encoding: ENCODINGS[c.format] ?? 'BASE64',
    ...(length === undefined ? {} : { length }),
    ...(minLength === undefined ? {} : { minLength }),
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(allow === undefined ? {} : { allowMissingPadding: allow }),
  };
}

/**
 * What a caller's refusal answered, and whether it was handed what the read or write had. It is no
 * `Error`, which a format throws as it throws any answer: no stack is taken for each of the
 * suite's thousands of refusals.
 */
class Recorded {
  constructor(
    readonly handed: boolean,
    readonly refusal: SyntaxRefusal | { readonly constraint: BytesConstraint },
  ) {}
}

function recorded(
  handed: boolean,
  refusal: SyntaxRefusal | { readonly constraint: BytesConstraint },
): Error {
  return new Recorded(handed, refusal) as unknown as Error;
}

/** The figure of `format` that `constraint` names, which a refusal of it is handed. */
function boundOf(format: BytesFormat, constraint: BytesConstraint): number | undefined {
  switch (constraint) {
    case 'MIN_LENGTH':
      return format.options.minLength;
    case 'MAX_LENGTH':
      return format.options.maxLength;
    case 'LENGTH':
      return format.options.length;
  }
}

/**
 * A format of `options` whose refusals record what they are handed: a read's of the text `whole`,
 * as the range `[from, to)`, whose index is stated in code points of the range; a write's of
 * `text`. Each is held to be handed the format itself.
 */
function recording(
  options: BytesFormatOptions,
  whole: string,
  from: number,
  to: number,
  text: string,
): BytesFormat {
  const before = codePointLength(whole.slice(0, from));
  // The format is made after its refusals, which ask whether it is the one they are handed.
  const made: { self?: BytesFormat } = {};
  const inRange = (index: number | undefined): number | undefined =>
    index === undefined ? undefined : codePointIndex(whole, index) - before;
  const readRefusal: BytesReadRefusal = {
    syntax: (given, start, end, format, reason: BytesSyntaxReason, index) =>
      recorded(given === whole && start === from && end === to && format === made.self, {
        reason,
        index: inRange(index),
      }),
    length: (given, start, end, format, constraint, count, bound) =>
      recorded(
        given === whole &&
          start === from &&
          end === to &&
          format === made.self &&
          bound === boundOf(format, constraint) &&
          count >= 0,
        { constraint },
      ),
  };
  const writeRefusal: BytesWriteRefusal = {
    syntax: (given, format, reason, index) =>
      recorded(given === text && format === made.self, {
        reason,
        index: index === undefined ? undefined : codePointIndex(text, index),
      }),
    length: (format, constraint, count, bound) =>
      recorded(format === made.self && bound === boundOf(format, constraint) && count >= 0, {
        constraint,
      }),
  };
  const self = bytesFormat({ ...options, readRefusal, writeRefusal });
  made.self = self;
  return self;
}

/** What differs between the library's answers and the case's, empty where the case holds. */
export function judgeBytes(c: HubCase): string[] {
  const encoding = ENCODINGS[c.format];
  if (encoding === undefined) return [`no encoding of the library is the format ${c.format}`];
  const options = optionsOf(c);

  if (c.refused?.options === true) {
    const out: string[] = [];
    if (bytesOptionViolations(options).length === 0) {
      out.push('bytesOptionViolations found none, expected a refusal of the options');
    }
    const built = outcomeOf(() => bytesFormat(options));
    if ('value' in built) {
      out.push('bytesFormat made a format, expected a refusal of the options');
    } else if (!(built.thrown instanceof RangeError)) {
      out.push(`bytesFormat threw ${describeThrown(built.thrown)}, expected a RangeError`);
    }
    return out;
  }

  const text = c.input;
  if (text === undefined)
    return ['the case holds no input, and every format of the hub reads a text'];
  const out: string[] = [];
  if (bytesOptionViolations(options).length > 0) {
    out.push('bytesOptionViolations found one, and the case makes a format');
  }
  const format = bytesFormat(options);
  const whole = `${BEFORE}${text}${AFTER}`;
  const from = BEFORE.length;
  const to = from + text.length;
  const ranged = recording(format.options, whole, from, to, text);
  // The format of no option is asked the cases of base64 that set none.
  const standard = c.options === undefined && encoding === 'BASE64';

  const syntax = (thrown: unknown): SyntaxRefusal | undefined => {
    if (thrown instanceof BytesSyntaxError) {
      return {
        reason: thrown.reason,
        index: thrown.index === undefined ? undefined : codePointIndex(text, thrown.index),
      };
    }
    return thrown instanceof Recorded && thrown.handed && 'reason' in thrown.refusal
      ? thrown.refusal
      : undefined;
  };
  const constraint = (thrown: unknown): string | undefined => {
    if (thrown instanceof BytesConstraintError) return thrown.constraint.toLowerCase();
    return thrown instanceof Recorded && thrown.handed && 'constraint' in thrown.refusal
      ? thrown.refusal.constraint.toLowerCase()
      : undefined;
  };
  const sliced = (octets: Uint8Array, start: number, end: number): Uint8Array =>
    octets.slice(start, end);

  out.push(
    ...judgeRead<Uint8Array>(c, {
      raising: {
        ...(standard
          ? { 'STANDARD_BYTES_FORMAT.read': () => STANDARD_BYTES_FORMAT.read(text) }
          : {}),
        'format.read': () => format.read(text),
        'format.read of a range': () => ranged.read(whole, from, to),
        'format.readValue': () => format.readValue(text, sliced),
        'format.readValue of a range': () => ranged.readValue(whole, sliced, from, to),
      },
      optional: {
        ...(standard
          ? { 'STANDARD_BYTES_FORMAT.tryRead': () => STANDARD_BYTES_FORMAT.tryRead(text) }
          : {}),
        'format.tryRead': () => format.tryRead(text),
        'format.tryRead of a range': () => ranged.tryRead(whole, from, to),
        'format.tryReadValue': () => format.tryReadValue(text, sliced),
        'format.tryReadValue of a range': () => ranged.tryReadValue(whole, sliced, from, to),
      },
      boolean: {
        ...(standard
          ? { 'STANDARD_BYTES_FORMAT.isValid': () => STANDARD_BYTES_FORMAT.isValid(text) }
          : {}),
        'format.isValid': () => format.isValid(text),
        'format.isValid of a range': () => ranged.isValid(whole, from, to),
        'format.isWritableString': () => format.isWritableString(text),
      },
      syntax,
      constraint,
      differs: (value, accepted) =>
        base16(value) === accepted
          ? undefined
          : `${base16(value)}, expected ${JSON.stringify(accepted)}`,
      write: (value) => format.write(value),
    }),
  );

  // The text as given: read, and written, as the case reads it, and answered as given.
  const { written: _written, ...asGiven } = c;
  out.push(
    ...judgeRead<string>(asGiven, {
      raising: {
        'format.readString': () => format.readString(text),
        'format.readString of a range': () => ranged.readString(whole, from, to),
        'format.writeString': () => format.writeString(text),
        'format.writeString, refused by a caller': () => ranged.writeString(text),
      },
      optional: {
        'format.tryReadString': () => format.tryReadString(text),
        'format.tryReadString of a range': () => ranged.tryReadString(whole, from, to),
      },
      syntax,
      constraint,
      differs: (value) =>
        value === text ? undefined : `${JSON.stringify(value)}, expected the text as given`,
    }),
  );

  out.push(...judgeWrites(c, format, ranged, text));
  return out;
}

/**
 * The write of the octets the case reads to, by parts and checked, and of the octets of a text
 * refused for their number, which the format's write refuses for the same constraint.
 */
function judgeWrites(c: HubCase, format: BytesFormat, ranged: BytesFormat, text: string): string[] {
  const out: string[] = [];
  let octets: Uint8Array | undefined;
  if (typeof c.accepted === 'string') {
    octets = octetsOf(c.accepted);
  } else if (c.refused?.constraint !== undefined) {
    // A text of the encoding, read with no bound, is judged by the case's bounds as octets.
    const { encoding, allowMissingPadding } = format.options;
    octets = bytesFormat({ encoding, allowMissingPadding, maxLength: 134_217_728 }).tryRead(text);
  }
  if (octets === undefined) return out;
  const padded = new Uint8Array(octets.length + 5);
  padded.set(octets, 3);
  const end = 3 + octets.length;
  const expected = c.refused?.constraint;
  if (format.isWritable(octets) !== (expected === undefined)) {
    out.push(`format.isWritable answered ${String(!expected)}`);
  }
  if (format.isWritableParts(padded, 3, end) !== (expected === undefined)) {
    out.push(`format.isWritableParts answered ${String(!expected)}`);
  }
  const writes: Readonly<Record<string, () => string>> = {
    'format.write': () => format.write(octets),
    'format.writeParts': () => format.writeParts(padded, 3, end),
    'format.write, refused by a caller': () => ranged.write(octets),
  };
  for (const [name, write] of Object.entries(writes)) {
    const outcome = outcomeOf(write);
    if (expected === undefined) {
      if ('thrown' in outcome) {
        out.push(`${name} threw ${describeThrown(outcome.thrown)}`);
      } else if (outcome.value !== c.written) {
        out.push(`${name} wrote ${JSON.stringify(outcome.value)}, expected ${String(c.written)}`);
      }
      continue;
    }
    const thrown = 'thrown' in outcome ? outcome.thrown : undefined;
    const named =
      thrown instanceof BytesConstraintError
        ? thrown.constraint.toLowerCase()
        : thrown instanceof Recorded && thrown.handed && 'constraint' in thrown.refusal
          ? thrown.refusal.constraint.toLowerCase()
          : undefined;
    if (named !== expected) {
      out.push(
        `${name} ${'value' in outcome ? 'wrote a text' : `threw ${describeThrown(thrown)}`}, ` +
          `expected a refusal for the constraint ${expected}`,
      );
    }
  }
  return out;
}

/** What the hub's README lists, by format. */
export const BYTES_FORMATS: Readonly<Record<string, Format>> = {
  base64: FORMAT,
  base64url: FORMAT,
  base32: FORMAT,
  base16: FORMAT,
};
