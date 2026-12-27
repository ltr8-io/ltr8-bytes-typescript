import { BYTES_ENCODINGS, type BytesEncoding } from './rfc4648.js';

/** Whether a value given as a text is one: a caller outside the type checker may give anything. */
export function isText(text: unknown): text is string {
  return typeof text === 'string';
}

/** Whether a value given as an encoding is one of the four. */
export function isEncoding(encoding: unknown): encoding is BytesEncoding {
  return (BYTES_ENCODINGS as readonly unknown[]).includes(encoding);
}

export function checkedText(text: string): string {
  if (!isText(text)) {
    throw new TypeError('text must be a string');
  }
  return text;
}

/** Whether a value given as octets is a `Uint8Array`, which a check answers of anything. */
export function isOctets(octets: unknown): octets is Uint8Array {
  // An object that only inherits from `Uint8Array` is an instance of it and no view.
  return ArrayBuffer.isView(octets) && octets instanceof Uint8Array;
}

export function checkedOctets(octets: Uint8Array): Uint8Array {
  if (!isOctets(octets)) {
    throw new TypeError('octets must be a Uint8Array');
  }
  return octets;
}

export function checkedEncoding(encoding: BytesEncoding): BytesEncoding {
  if (!isEncoding(encoding)) {
    throw new TypeError(`encoding must be one of ${BYTES_ENCODINGS.join(', ')}`);
  }
  return encoding;
}
