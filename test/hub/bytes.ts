import {
  BytesConstraintError,
  bytesFormat,
  bytesOptionViolations,
  BytesSyntaxError,
  STANDARD_BYTES_FORMAT,
  type BytesEncoding,
  type BytesFormat,
  type BytesFormatOptions,
  type BytesReadRefusal,
  type BytesWriteRefusal,
} from '../../src/index.js';
import * as PACKAGE from '../../src/index.js';
import {
  type Adapter,
  base16,
  type Counts,
  type FormatAdapter,
  type HubCase,
  type Json,
  type Listing,
  octetsOf,
  type Options,
  type PackageExports,
  type PortRefusal,
  type ReadEntry,
  refusalFigures,
  recorded,
  type RefusalKind,
  type WriteEntry,
} from './suite.js';

/**
 * ltr8-bytes's adapter for the shared reader of `suite.ts`: what the hub's README lists of each of
 * the four formats, how this port makes each from a case's options, with its own refusals and with
 * the reader's caller refusals, and what each of its reads and writes answers as a case states it.
 * A value is the octets, a `Uint8Array` here, and a case states it in lower-case base16.
 */

/** The encoding of each format the README names. */
export const ENCODINGS: Readonly<Record<string, BytesEncoding>> = {
  base64: 'BASE64',
  base64url: 'BASE64URL',
  base32: 'BASE32',
  base16: 'BASE16',
};

/**
 * The three options of length. Each counts the value, the octets, so each is a constraint on the
 * value, which a read judges of the text's size before its form (the README, The options).
 */
const LENGTHS = ['min_length', 'max_length', 'length'];
const OPTIONS = [...LENGTHS, 'allow_missing_padding'];

/** The reasons of each format, and whether each names a position (The reasons). */
const REASONS: Readonly<Record<string, Readonly<Record<string, boolean>>>> = {
  base64: { LENGTH: false, CHARACTER: true, PADDING: true, TRAILING: true },
  base64url: { LENGTH: false, CHARACTER: true, PADDING: true, TRAILING: true },
  base32: { LENGTH: false, CHARACTER: true, PADDING: true },
  base16: { LENGTH: false, CHARACTER: true },
};

function listing(format: string): Listing {
  return {
    options: OPTIONS,
    reasons: REASONS[format] ?? {},
    constraints: LENGTHS,
    valueLengths: LENGTHS,
    writes: true,
    writesValue: true,
  };
}

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

/** A refusal of the reader's caller refusal of a read, holding what the library handed it. */
function read(
  handed: { text: string; from: number; to: number; format: object },
  kind: RefusalKind,
  name: string,
  more: Partial<PortRefusal> = {},
): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'read', handed });
}

/** A refusal of the reader's caller refusal of a write. */
function write(kind: RefusalKind, name: string, more: Partial<PortRefusal> = {}): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'write' });
}

/**
 * A way the library could hand a write's refusal something other than what it was given, which
 * the adapter is made with to show that its tests fail it: another format, or another text.
 */
export type Handing = 'another format' | 'another written text';

/**
 * A format made with the reader's caller refusals. A read's refusal keeps what it is handed, the
 * text, the range and the format, which the reader holds to what the read was given (`handed`).
 * The reader holds nothing a write's refusal is handed, so this does: a write's refusal handed
 * another format than the one made here, or a write's `syntax` handed a text whose own refusal by
 * the library is not the reason and index it is handed, answers a refusal of a name no case
 * states, which fails the case. `wrongly` alters what a write's refusal is handed, as a library
 * at fault would.
 */
export function callerFormat(options: BytesFormatOptions, wrongly?: Handing): object {
  const made: { format?: object } = {};
  const handed = (what: string) => write('syntax', `the refusal was handed ${what}`);
  /** The library's own reason and index of `text`, by a format of the same options. */
  const own = (text: string): string => {
    try {
      recorded(bytesFormat, options).read(text);
      return 'none';
    } catch (thrown) {
      return thrown instanceof BytesSyntaxError
        ? `${thrown.reason} ${String(thrown.index)}`
        : 'none';
    }
  };
  const readRefusal: BytesReadRefusal = {
    syntax: (text, from, to, format, reason, index) =>
      read({ text, from, to, format }, 'syntax', reason, index === undefined ? {} : { index }),
    length: (text, from, to, format, constraint, count, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { count, bound }),
  };
  const writeRefusal: BytesWriteRefusal = {
    syntax: (given, givenFormat, reason, index) => {
      const format = wrongly === 'another format' ? STANDARD_BYTES_FORMAT : givenFormat;
      const text = wrongly === 'another written text' ? '' : given;
      if (format !== made.format) return handed('another format');
      if (own(text) !== `${reason} ${String(index)}`) return handed('another text');
      return write('syntax', reason, index === undefined ? {} : { index });
    },
    length: (givenFormat, constraint, count, bound) => {
      const format = wrongly === 'another format' ? STANDARD_BYTES_FORMAT : givenFormat;
      if (format !== made.format) return handed('another format');
      return write('constraint', constraint, { count, bound });
    },
  };
  made.format = recorded(bytesFormat, { ...options, readRefusal, writeRefusal });
  return made.format;
}

/**
 * The library's refusal, or the reader's, in what was thrown: its reason or its constraint, and
 * each figure the error holds, its index, its count and its bound, whatever its kind
 * (`refusalFigures`), so that a figure where none is due fails.
 */
export function refusalOf(thrown: unknown): PortRefusal | undefined {
  if (thrown instanceof CallerRefusal) return thrown.refusal;
  const figures = refusalFigures(thrown);
  if (thrown instanceof BytesSyntaxError) {
    return { kind: 'syntax', name: thrown.reason, ...figures };
  }
  if (thrown instanceof BytesConstraintError) {
    return { kind: 'constraint', name: thrown.constraint, ...figures };
  }
  return undefined;
}

/** The port's options of a case's options, `format`'s encoding among them. */
export function optionsOf(format: string, options: Options = {}): BytesFormatOptions {
  const encoding = ENCODINGS[format];
  if (encoding === undefined) throw new TypeError(`no format ${format}`);
  const out: Record<string, unknown> = { encoding };
  for (const [option, held] of Object.entries(options)) {
    if (option === 'allow_missing_padding') {
      if (typeof held !== 'boolean') throw new TypeError('allow_missing_padding is no boolean');
      out.allowMissingPadding = held;
    } else if (LENGTHS.includes(option)) {
      if (typeof held !== 'number') throw new TypeError(`${option} is no number`);
      out[option.replace(/_([a-z])/gu, (_, letter: string) => letter.toUpperCase())] = held;
    } else {
      throw new TypeError(`no option ${option}`);
    }
  }
  return out;
}

/** The octets of a case's `value`, which is lower-case base16. */
function valueOctets(fields: Json): Uint8Array {
  if (typeof fields !== 'string') throw new TypeError('the value is no text of octets');
  return octetsOf(fields);
}

/** A value function: the octets it is handed, as a case states them. */
export const asStated = (octets: Uint8Array, from: number, to: number): Json =>
  base16(octets.subarray(from, to));

const asGiven = (_accepted: Json, given: string): Json => given;
const same = (answer: unknown): Json => answer as Json;

const READS: readonly ReadEntry[] = [
  { name: 'read', kind: 'raising' },
  { name: 'tryRead', kind: 'quiet' },
  { name: 'isValid', kind: 'whether' },
  { name: 'readValue', kind: 'raising', extra: [asStated], answer: same },
  { name: 'tryReadValue', kind: 'quiet', extra: [asStated], answer: same },
  { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
  { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
];

/** Octets placed among others, so that a write of parts is asked of a range of a larger array. */
const BEFORE = Uint8Array.of(0xff, 0x00);
const AFTER = Uint8Array.of(0x7f);

function among(octets: Uint8Array): Uint8Array {
  const out = new Uint8Array(BEFORE.length + octets.length + AFTER.length);
  out.set(BEFORE, 0);
  out.set(octets, BEFORE.length);
  out.set(AFTER, BEFORE.length + octets.length);
  return out;
}

const WRITES: readonly WriteEntry[] = [
  { name: 'write', check: 'isWritable', args: (_fields, held) => [held] },
  {
    name: 'writeParts',
    check: 'isWritableParts',
    args: (_fields, held) => {
      const octets = held as Uint8Array;
      return [among(octets), BEFORE.length, BEFORE.length + octets.length];
    },
  },
];

/** The adapter of one format, whose caller refusals are handed what `wrongly` says. */
function format(name: string, wrongly?: Handing): FormatAdapter {
  return {
    listing: listing(name),
    factory: bytesFormat.name,
    make: (options, asCaller) =>
      asCaller
        ? callerFormat(optionsOf(name, options), wrongly)
        : recorded(bytesFormat, optionsOf(name, options)),
    ...(name === 'base64'
      ? { standard: { name: 'STANDARD_BYTES_FORMAT', format: STANDARD_BYTES_FORMAT } }
      : {}),
    // The factory refuses options with a plain RangeError, which a refusal of a text never is.
    optionsRefusal: RangeError,
    violations: {
      name: bytesOptionViolations.name,
      refuses: (options) => recorded(bytesOptionViolations, optionsOf(name, options)).length > 0,
    },
    reads: READS,
    writes: WRITES,
    writeText: { name: 'writeString', check: 'isWritableString' },
    refusal: refusalOf,
    value: valueOctets,
    valueFields: (held) => base16(held as Uint8Array),
    // A range is read from among characters of the alphabet, `=` and one beyond U+FFFF.
    around: { before: 'A\u{1F600}', after: '=A' },
    // A read takes a string alone (the README, A text is a string or octets).
    readsOctets: false,
    // The maxLength a format holds in its options, which the reader holds to the README's.
    heldLength: (made) => (made as BytesFormat).options.maxLength,
  };
}

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  bytesFormat: 160,
  bytesOptionViolations: 5_367,
  'isValid(a range of a string)': 11_855,
  'isValid(string)': 11_855,
  isWritable: 4_842,
  'isWritable again': 398,
  isWritableParts: 4_842,
  'isWritableParts again': 398,
  isWritableString: 11_855,
  'read again': 530,
  'read again, nothing read': 331,
  'read back': 1_609,
  'read(a range of a string)': 11_855,
  'read(string)': 11_855,
  'readString(a range of a string)': 11_855,
  'readString(string)': 11_855,
  'readValue(a range of a string)': 11_855,
  'readValue(string)': 11_855,
  'tryRead(a range of a string)': 11_855,
  'tryRead(string)': 11_855,
  'tryReadString(a range of a string)': 11_855,
  'tryReadString(string)': 11_855,
  'tryReadValue(a range of a string)': 11_855,
  'tryReadValue(string)': 11_855,
  write: 4_842,
  'write again': 398,
  writeParts: 4_842,
  'writeParts again': 398,
  writeString: 11_855,
};

/** The hub's commit the figures are of. */
export const PIN = 'f5bdc1ab8d1a88761ef12a1bf6a87147a723c310';

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 5_931, skipped: { octets: 859 }, asked: ASKED };

const REFUSAL_CLASS =
  "a class of the library's refusals, which the adapter's refusal reads; " +
  'test/parser-error.test.ts holds it';
const LIBRARY_REFUSAL =
  "the library's own refusal, which a format made with no refusal uses: every case asked of a " +
  "format with the library's refusals asks it; test/refusal.test.ts holds it";

/** The package's exports the reader does not ask, each with why. */
const EXPORTS: PackageExports = {
  index: PACKAGE,
  setAside: {
    BytesSyntaxError: REFUSAL_CLASS,
    BytesConstraintError: REFUSAL_CLASS,
    BYTES_READ_REFUSAL: LIBRARY_REFUSAL,
    BYTES_WRITE_REFUSAL: LIBRARY_REFUSAL,
    isBytesParserError: "a guard of the library's refusals; test/parser-error.test.ts asks it",
    BYTES_ENCODINGS:
      'the names of the four encodings, which the adapter maps the formats to; ' +
      "test/hub/bytes.test.ts holds the adapter's map to it, and test/surface.test.ts asks it",
  },
};

/** The capabilities this port declares lacking, as the hub's docs/differences.md states them. */
export const DECLARED: readonly string[] = ['octets'];

/** The cases of the hub's own capability `allow_missing_padding` (The capabilities). */
export function missingPadding(c: HubCase): boolean {
  return (
    c.options?.allow_missing_padding !== undefined || c.id.startsWith('choice-missing-padding.')
  );
}

/** The adapter of ltr8-bytes; `wrongly`, how its caller refusals are handed what they are. */
export function bytesAdapter(wrongly?: Handing): Adapter {
  return {
    hub: 'ltr8-bytes',
    exports: EXPORTS,
    formats: Object.fromEntries(
      Object.keys(ENCODINGS).map((name) => [name, format(name, wrongly)]),
    ),
    declared: { octets: 'its reads take a string, and none takes octets' },
    own: { allow_missing_padding: missingPadding },
    counts: COUNTS,
    // The commit of the hub these figures are of, which scripts/fetch-references.sh fetches.
    pin: PIN,
    // A refusal's class name and the name of its reason or constraint, and its figures.
    refusalFields: {
      name: 'name',
      reason: 'name',
      constraint: 'name',
      index: 'figure',
      count: 'figure',
      bound: 'bound',
    },
  };
}
