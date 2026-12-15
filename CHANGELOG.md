# Changelog

What each version of `@ltr8/bytes` changed. The versions are the project's, the same in every port.

## Unreleased

The first release. It reads and writes the base encodings of RFC 4648: base64, base64url, base32 and
base16. It depends on `@ltr8/unicode-units`. A refusal's message quotes nothing of the text, which
may be a key or a token: it states the encoding, the reason, the index and a count. The options count the octets a text holds, known from its size in code points and its
padding.
