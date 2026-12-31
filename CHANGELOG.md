# Changelog

What each version of `@ltr8/bytes` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## 1.1.0 - YYYY-MM-DD

What a caller of 1.0.0 gains, loses and must change. The README's "What 1.0.0's functions became"
gives the call on a format for each removed function.

Removed:

- `parseBytes`, `tryParseBytes`, `isValidBytes`, `bytesRefusal` and `bytesText`.
- `bytesParser`, `BytesParser` and `BytesParserOptions`, with a parser's `parse`, `tryParse`,
  `isValid`, `refusal`, `violation`, `encoding` and `options`.
- `BytesRefusal`, `BytesSyntaxRefusal` and `BytesConstraintRefusal`, the refusal as data: the
  error states the same.

Changed:

- A write is bounded as a read is, 16 MiB of octets by default and up to 128 MiB by `maxLength`,
  and held to `minLength` and `length`. 1.0.0's `bytesText` was not bounded.
- Under an exact `length` and no `maxLength`, a text of more than 134,217,728 octets is refused for
  `MAX_LENGTH` with that bound, by the hub's rule (ltr8-io/ltr8-bytes#58). 1.0.0 refused it for
  `LENGTH`. A format's `options.maxLength` is 134,217,728 there; 1.0.0's parser held none.
- A typed array of another kind given `Uint8Array.prototype`, such as a `Float64Array`, is no
  `Uint8Array`: a check answers `false` and a write throws a `TypeError`. 1.0.0's `bytesText`
  wrote a text of its elements, which are not its octets.
- A `Uint8Array` of another realm, made in an iframe or a `node:vm` context, is octets, and is
  written from its own octets, as is one given another prototype: what is a `Uint8Array` is the
  kind the host made it as. 1.0.0's `bytesText` threw a `TypeError` for each.
- `bytesOptionViolations` takes a format's options, `encoding` among them, and an encoding that is
  none of the four is a `TypeError` from it as from `bytesFormat`.
- An option of the wrong type, `allowMissingPadding` that is no boolean or a refusal that is no
  object of two functions, is a `TypeError` from `bytesFormat`. Each option is read once, and a
  refusal's methods once, where the format is made; each method is called with the caller's
  object as `this`, and one changed after changes nothing.

Added:

- `bytesFormat(options)`, which makes a `BytesFormat`: it reads and writes the octets of one
  encoding under one set of options, frozen. The options are `encoding`, `'BASE64'` until given;
  `length`, `minLength` and `maxLength`, 1.0.0's; `allowMissingPadding`; and `readRefusal` and
  `writeRefusal`. `STANDARD_BYTES_FORMAT` is base64 with no option set
  (ltr8-io/ltr8-io-standards#99). A format's `options` are its options resolved and frozen, every
  one but the two refusals, and `bytesFormat(format.options)` makes a format that reads, writes and
  refuses the same texts, with the library's own refusals.
- The types `BytesFormatOptions`, `ResolvedBytesFormatOptions`, the options a format holds, every
  one resolved, `BytesOptionName`, the name of an option `bytesOptionViolations` reports, and
  `BytesValue`, the value function `readValue` is given.
- Its reads, each of a text or of a range of it, `from` and `to` in UTF-16 units: `read`,
  `readValue` with a value function given at the read, `readString`, which answers the text as
  given; beside each a `tryRead` form, and `isValid`. A refusal of a range has its index in the
  whole text. A range that is not one is a `RangeError` from every read, a quiet one included, and
  is not clamped.
- Its writes: `write(octets)`, `writeParts(octets, from, to)`, and `writeString(text)`, which
  answers the text as given where the format reads it and refuses it as a read does. `isWritable`,
  `isWritableParts` and `isWritableString` say whether a write would succeed, and never throw for
  the value they are given, but what the caller's own code throws: each answers `false` for what
  is no `Uint8Array` or no string, a proxy and an `Array` among them. A check and a write read a
  `Uint8Array` once, through the host's own `%TypedArray%` accessors, so a subclass's `length`,
  `byteOffset`, `subarray`, species or iterator is never asked. A view over a detached buffer, or
  out of its buffer's bounds, holds no octets, as 1.0.0 read it. A range bound of `null` is a
  `RangeError`: only `undefined` is absent.
- `BytesReadRefusal` and `BytesWriteRefusal`, whose functions answer what a refused read or write
  throws, and `BYTES_READ_REFUSAL` and `BYTES_WRITE_REFUSAL`, the library's own. Each is handed the
  format that refused. A read's `syntax` and `length` are handed the very text the read was given,
  with the range. A write's `syntax` is handed the caller's text, and its `length` the constraint,
  the count and the bound, and nothing of the octets or the text.
- `allowMissingPadding`, off unless it is set: base64 or base64url whose last quantum is short of
  its padding is read as its padded quantum, `TQ` and `TQ=` as `TQ==`, as RFC 9651 and RFC 7515
  write it. A quantum of one character is still refused, for `LENGTH` with no `=` and for `PADDING`
  with one, and more `=` than complete the quantum for `TRAILING`. `bytesFormat` refuses it set for
  base32 or base16 with a `RangeError`, and `bytesOptionViolations` reports it as a `CONFLICT` with
  `encoding` (ltr8-io/ltr8-bytes#55).

The errors, `BytesSyntaxError` and `BytesConstraintError`, their reasons and constraints,
`BytesParserError` and `isBytesParserError` are unchanged.

## 1.0.0 - 2026-12-17

The first release. It reads and writes the base encodings of RFC 4648: base64, base64url, base32 and
base16. It depends on `@ltr8/unicode-units`. A refusal holds nothing of the text, which may be a
key or a token (ltr8-io/ltr8-bytes#34): its message states the encoding, the reason, the index and a
count, no field of an error or of a refusal as data holds the text or a character of it, and no
error has a cause. A caller that shows the text quotes it itself, with `@ltr8/unicode-units`'
`quote`. The options count the octets a text holds, known from its size in code points and its
padding.

Every refusal of a read is a `BytesParserError`, the type `BytesSyntaxError | BytesConstraintError`,
and `isBytesParserError(e)` tells one from any other value (ltr8-io/ltr8-bytes#44). Each kind keeps
its host superclass, `SyntaxError` and `RangeError`, and `instanceof` narrows the union. A
`BytesConstraintError`, and a `BytesConstraintRefusal`, carry `bound`, the `minLength`, `maxLength`
or `length` the text was held to, beside its `count`. No refusal of this library is a limit, the
kind no option moves. A minor version may add a kind of refusal, as it may a reason, so a caller
that narrows over the kinds keeps a default arm.
