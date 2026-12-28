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

// The typed array's own accessors, which no subclass of the caller's can replace: a view is read
// through them, once, so that a `length` or `byteOffset` getter of a subclass is never asked.
const TYPED_ARRAY = Object.getPrototypeOf(Uint8Array.prototype) as object;
function intrinsic(name: string | symbol): (this: unknown) => unknown {
  const descriptor = Object.getOwnPropertyDescriptor(TYPED_ARRAY, name);
  // The accessor is called below with the caller's view as `this`, which is what it is for.
  const getter: unknown = descriptor === undefined ? undefined : Reflect.get(descriptor, 'get');
  if (typeof getter !== 'function') {
    throw new Error(`the host's typed array has no ${String(name)}`);
  }
  return getter as (this: unknown) => unknown;
}
const BUFFER = intrinsic('buffer');
const BYTE_OFFSET = intrinsic('byteOffset');
const LENGTH = intrinsic('length');
const KIND = intrinsic(Symbol.toStringTag);

/** Whether a value given as octets is a `Uint8Array`, which a check answers of anything. */
export function isOctets(octets: unknown): octets is Uint8Array {
  // The host's own tag names the kind a typed array was made as, and is undefined for anything
  // else, a proxy and an object that only inherits from `Uint8Array` among them, where a prototype
  // may be another kind's. `instanceof` then refuses a `Uint8Array` of another realm, or given
  // another prototype, as 1.0.0 refused it.
  return KIND.call(octets) === 'Uint8Array' && octets instanceof Uint8Array;
}

/**
 * A snapshot of a value given as octets: where it is a `Uint8Array`, a plain `Uint8Array` over the
 * same memory, its buffer, offset and length read once through the host's own accessors; and
 * otherwise `undefined`. A view of length 0 is a new empty array: so is a view over a detached
 * buffer, and one out of its buffer's bounds, whose length the host answers 0, and over whose
 * buffer no view can be made. A check and a write judge and spell the snapshot alone.
 */
export function octetsOf(octets: unknown): Uint8Array | undefined {
  if (!isOctets(octets)) {
    return undefined;
  }
  const length = LENGTH.call(octets) as number;
  if (length === 0) {
    return new Uint8Array(0);
  }
  const buffer = BUFFER.call(octets) as ArrayBufferLike;
  const offset = BYTE_OFFSET.call(octets) as number;
  return new Uint8Array(buffer, offset, length);
}

export function checkedOctets(octets: Uint8Array): Uint8Array {
  const snapshot = octetsOf(octets);
  if (snapshot === undefined) {
    throw new TypeError('octets must be a Uint8Array');
  }
  return snapshot;
}

export function checkedEncoding(encoding: BytesEncoding): BytesEncoding {
  if (!isEncoding(encoding)) {
    throw new TypeError(`encoding must be one of ${BYTES_ENCODINGS.join(', ')}`);
  }
  return encoding;
}
