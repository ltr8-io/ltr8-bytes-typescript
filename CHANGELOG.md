# Changelog

What each version of `@ltr8/bytes` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## Unreleased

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
