# @ltr8/bytes

`@ltr8/bytes` is a TypeScript library for the base encodings of
[RFC 4648](https://www.rfc-editor.org/rfc/rfc4648): base64, base64url, base32 and base16, in which
octets are carried as text where only text can go.

It is the TypeScript port of the ltr8-bytes project, one library in several languages, whose hub
is [ltr8-io/ltr8-bytes](https://github.com/ltr8-io/ltr8-bytes). The documentation of the ltr8
libraries is published at https://ltr8.io.

The current release is 1.0.0, on npm:

```sh
npm install @ltr8/bytes
```

## Use

```ts
import {
  bytesParser,
  bytesRefusal,
  bytesText,
  isValidBytes,
  parseBytes,
  tryParseBytes,
} from '@ltr8/bytes';

parseBytes('TWFu', 'BASE64'); // Uint8Array [77, 97, 110]; a BytesSyntaxError if it is not base64
tryParseBytes('TWF', 'BASE64'); // undefined
isValidBytes('4d616e', 'BASE16'); // true
bytesText(new Uint8Array([77, 97, 110]), 'BASE32'); // 'JVQW4==='
bytesRefusal('TW-u', 'BASE64'); // { reason: 'CHARACTER', index: 2 }
```

The value is the octets, the host's `Uint8Array`, and the library defines no type for it. Every
array returned is new and the caller's, and every array given is read and not kept. An array given
must be a `Uint8Array` of the realm the library runs in: one made in an iframe or a `node:vm`
context is refused with a `TypeError`, and `new Uint8Array(octets)` makes one that is read. The
encodings are the four strings of `BYTES_ENCODINGS`: `'BASE64'`, `'BASE64URL'`, `'BASE32'` and
`'BASE16'`. A minor version may add an encoding; a caller that matches every encoding keeps a
default case.

A parser admits only some numbers of octets, and judges the number before it decodes anything:

```ts
const sha256 = bytesParser('BASE64', { length: 32 });
sha256.parse('47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='); // 32 octets
sha256.tryParse('TWFu'); // undefined: 3 octets
sha256.refusal('TWFu'); // { constraint: 'LENGTH', count: 3, bound: 32 }
```

`bytesParser` takes `minLength`, `maxLength` and `length`, and throws a `RangeError` for options
that admit nothing; `bytesOptionViolations` answers every such fault of them as data. A parser is
frozen, and each of its functions may be called apart from it.

### How long a text may be

| What is read    | Default             | At most               | Counted in                                     |
| --------------- | ------------------- | --------------------- | ---------------------------------------------- |
| Any of the four | 16,777,216 (16 MiB) | 134,217,728 (128 MiB) | octets decoded, and not characters of the text |

The bounds are this library's and no standard's. A parser takes a longer text:

```ts
const parser = bytesParser('BASE64', { maxLength: 64 * 1024 * 1024 });
parser.parse(text); // of up to 64 MiB of octets
bytesParser('BASE64', { length: 20 * 1024 * 1024 }); // an exact length needs no maxLength
```

A text of more octets than the greatest bound is for a decoder of one's own, read a piece at a time.

The number of octets is known from the size of the text, in code points, and its padding, so a text
past the bound is refused before any of it is read, and may be of the encoding or not. It is refused
for the constraint `MAX_LENGTH`: a `BytesConstraintError`, whose message says
`16777217 octets are more than maxLength 16777216`. A refusal tells it from a malformed text:
`'constraint' in refusal`. Only a read is bounded: `bytesText` writes any number of octets.

## What it reads, and what it refuses

Each encoding reads its alphabet and nothing else: no space, no line break, no character of
another alphabet. The number of octets is judged first, then the length of the text, in code points,
and then its characters.

| Encoding    | Alphabet             | Padding                                                 | Case                                       |
| ----------- | -------------------- | ------------------------------------------------------- | ------------------------------------------ |
| `BASE64`    | RFC 4648 §4, `+` `/` | required, to a multiple of 4                            | as the alphabet                            |
| `BASE64URL` | RFC 4648 §5, `-` `_` | required, to a multiple of 4                            | as the alphabet                            |
| `BASE32`    | RFC 4648 §6          | required, to a multiple of 8: 1, 3, 4 or 6 `=`, or none | upper case only                            |
| `BASE16`    | RFC 4648 §8          | none                                                    | either, mixed included; written lower case |

The bits of a final character beyond the last whole octet are ignored, which RFC 4648 §3.5 lets a
decoder do: `TR==` reads as the one octet `TQ==` names, and is written back as `TQ==`.

A text refused is a `BytesSyntaxError`, a `SyntaxError`, with a `reason` and, where the reason
names a position, an `index` in UTF-16 units, as `String.prototype.at` takes it:

| `reason`    | What is wrong                                             | `index`                       |
| ----------- | --------------------------------------------------------- | ----------------------------- |
| `LENGTH`    | the length is not a multiple of the encoding's quantum    | absent                        |
| `CHARACTER` | a character outside the alphabet, where one of it belongs | that character                |
| `PADDING`   | padding that cannot end the text                          | its first `=`, in its quantum |
| `TRAILING`  | a character after the padding, in base64 and base64url    | the first character after it  |

A minor version may add a reason; a caller that matches every reason keeps a default case.

A text whose number of octets is refused is a `BytesConstraintError`, a `RangeError`, with the
`constraint`, the `count` of octets, and the `bound`, the `minLength`, `maxLength` or `length` it
was held to. A minor version may add a constraint; a caller that matches every constraint keeps a
default case. `bytesRefusal`, and a parser's `refusal`, answer the same as frozen data and make no
error; `tryParseBytes` and `isValidBytes` throw nothing, whatever they are given.

Either error is a `BytesParserError`, the type `BytesSyntaxError | BytesConstraintError`, and
`isBytesParserError(e)` tells one from any other value: what catching every refusal of a read, and
no other error, asks. `instanceof` narrows the union to each kind. No refusal of this library is a
limit, the kind no option moves: a `maxLength` may be raised to 128 MiB, and a text past even that
is refused as `MAX_LENGTH`, its `bound` the figure. A minor version may add a kind of refusal, as
it may a reason, so a caller that narrows over the kinds keeps a default arm.

```ts
try {
  bytesParser('BASE64', { length: 32 }).parse(text);
} catch (e) {
  if (!isBytesParserError(e)) throw e;
  if (e instanceof BytesSyntaxError) report(e.reason, e.index);
  else if (e instanceof BytesConstraintError) report(e.constraint, e.bound);
  else report('refused');
}
```

A refusal holds nothing of the text, which is often a key or a token, and is safe to log. Its
message states the encoding, the reason, the index and a count, such as
`expected a base64 character at index 6`; no field of an error or of a refusal as data holds the
text or a character of it, and no error has a cause. A caller that shows the text quotes it itself,
with `quote` of [`@ltr8/unicode-units`](https://www.npmjs.com/package/@ltr8/unicode-units).

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- One dependency, `@ltr8/unicode-units`, of the same family, which counts a text in code points.
  Nothing outside the family.
- ESM and CommonJS builds, with type declarations for each. A read returns
  `Uint8Array<ArrayBuffer>`, which the declarations need TypeScript 5.7 or later for.

## Building

```
./scripts/fetch-references.sh    # the conformance suite the tests read, from the hub
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

Every port of the project answers the same questions. The ports agree on `MAJOR.MINOR`, and the
patch is each port's own: every port at one `MAJOR.MINOR` has the same surface and gives the same
answers, but for the
[differences the hub lists](https://github.com/ltr8-io/ltr8-bytes/blob/main/docs/differences.md).

A problem with this library, or with the project, is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-bytes/issues), whichever port it concerns. Pull requests
are not accepted here: the ports must answer alike, so a change is made by the project across
every port at once, from an issue at the hub, which a pull request to one port cannot do. The
hub's [CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-bytes/blob/main/CONTRIBUTING.md) gives the
policy in full.

## Origin

`@ltr8/bytes` is written for [TSON](https://tson.io) (Typed Schema Object Notation), whose values
include octets. It knows nothing of TSON and is useful without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).
