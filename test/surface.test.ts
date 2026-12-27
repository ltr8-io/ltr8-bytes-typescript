import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes, exactly: a name that is not listed here is no promise to a caller.
 */
describe('the surface of the library', () => {
  it('is the names listed here and no other', () => {
    expect(Object.keys(library).sort()).toEqual(
      [
        // The encodings.
        'BYTES_ENCODINGS',
        // A format, and its refusals.
        'BYTES_READ_REFUSAL',
        'BYTES_WRITE_REFUSAL',
        'bytesFormat',
        'bytesOptionViolations',
        'STANDARD_BYTES_FORMAT',
        // A refusal.
        'BytesConstraintError',
        'BytesSyntaxError',
        'isBytesParserError',
      ].sort(),
    );
  });

  it('gives one read of each type, one read of the text as given, and one write of each', () => {
    const format = library.STANDARD_BYTES_FORMAT;
    expect(Object.keys(format).sort()).toEqual(
      [
        'options',
        'read',
        'tryRead',
        'readValue',
        'tryReadValue',
        'readString',
        'tryReadString',
        'isValid',
        'write',
        'writeParts',
        'writeString',
        'isWritable',
        'isWritableParts',
        'isWritableString',
      ].sort(),
    );
    expect(Object.keys(library.BYTES_READ_REFUSAL).sort()).toEqual(['length', 'syntax']);
    expect(Object.keys(library.BYTES_WRITE_REFUSAL).sort()).toEqual(['length', 'syntax']);
  });

  it('names the four encodings in the order RFC 4648 defines them', () => {
    expect(library.BYTES_ENCODINGS).toEqual(['BASE64', 'BASE64URL', 'BASE32', 'BASE16']);
    expect(Object.isFrozen(library.BYTES_ENCODINGS)).toBe(true);
  });
});
