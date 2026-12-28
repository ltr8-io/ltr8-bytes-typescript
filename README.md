# @ltr8/bytes

`@ltr8/bytes` is a TypeScript library for the base encodings of
[RFC 4648](https://www.rfc-editor.org/rfc/rfc4648): base64, base64url, base32 and base16, in which
octets are carried as text where only text can go.

It is the TypeScript port of the ltr8-bytes project, one library in several languages, whose hub
is [ltr8-io/ltr8-bytes](https://github.com/ltr8-io/ltr8-bytes). The documentation of the ltr8
libraries is published at https://ltr8.io.

This README describes `main`, whose formats are not released. The current release is 1.0.0, on npm,
and [What 1.0.0's functions became](#what-100s-functions-became) gives the call on a format for
each of its functions:

```sh
npm install @ltr8/bytes
```

## Use

```ts
import { bytesFormat, STANDARD_BYTES_FORMAT } from '@ltr8/bytes';

const base64 = STANDARD_BYTES_FORMAT; // base64, with no option set
base64.read('TWFu'); // Uint8Array [77, 97, 110]; a BytesSyntaxError if it is not base64
base64.tryRead('TWF'); // undefined
base64.write(new Uint8Array([77, 97, 110])); // 'TWFu'

const base16 = bytesFormat({ encoding: 'BASE16' });
base16.isValid('4d616e'); // true
bytesFormat({ encoding: 'BASE32' }).write(new Uint8Array([77, 97, 110])); // 'JVQW4==='
```

A format reads text to octets and writes octets to text, in one encoding under one set of options.
`bytesFormat(options)` makes one, and `STANDARD_BYTES_FORMAT` is base64 with no option set. The
options are:

| Option                | What it holds                                         | Unset                                            |
| --------------------- | ----------------------------------------------------- | ------------------------------------------------ |
| `encoding`            | `'BASE64'`, `'BASE64URL'`, `'BASE32'` or `'BASE16'`   | `'BASE64'`                                       |
| `length`              | the exact number of octets                            | none                                             |
| `minLength`           | the fewest octets                                     | 0                                                |
| `maxLength`           | the most octets, up to 134,217,728                    | 16,777,216, or 134,217,728 where `length` is set |
| `allowMissingPadding` | base64 or base64url whose padding is left off is read | `false`                                          |
| `readRefusal`         | what a refused read throws                            | `BYTES_READ_REFUSAL`, the library's errors       |
| `writeRefusal`        | what a refused write throws                           | `BYTES_WRITE_REFUSAL`, the library's errors      |

`bytesFormat` throws a `RangeError` for options that admit nothing, and a `TypeError` for options
of the wrong type; `bytesOptionViolations` answers every fault of the first kind as data. A format
is frozen, and its `options` are the options that describe it, resolved and frozen: every option
but the two refusals. `bytesFormat(format.options)` makes a format that reads and writes the same
texts and refuses the same ones, with the library's own refusals; a caller that gave its own adds
them, `bytesFormat({ ...format.options, readRefusal, writeRefusal })`. Each of its functions may be
called apart from it.

| Read                                       | What it answers                                         |
| ------------------------------------------ | ------------------------------------------------------- |
| `read(text, from?, to?)`                   | the octets, a new `Uint8Array`                          |
| `readValue(text, value, from?, to?)`       | what `value(octets, from, to)` makes of them            |
| `readString(text, from?, to?)`             | the text as given, or the range of it, where it is read |
| `tryRead`, `tryReadValue`, `tryReadString` | the same, or `undefined` where the text is refused      |
| `isValid(text, from?, to?)`                | whether the text is read                                |

| Write                                               | What it answers                                  |
| --------------------------------------------------- | ------------------------------------------------ |
| `write(octets)`                                     | the text of the octets                           |
| `writeParts(octets, from, to)`                      | the text of the octets from `from` to `to`       |
| `writeString(text)`                                 | the text as given, where the format reads it     |
| `isWritable`, `isWritableParts`, `isWritableString` | whether the write of the same arguments succeeds |

A read refuses with a `BytesSyntaxError` or a `BytesConstraintError`, and so does a write: a write
of octets refuses for their number alone, and `writeString` refuses the text as `read` does. A
quiet form and a check answer `undefined` or `false` for a text that is not a string, and the forms
that throw throw a `TypeError` for it. A value function that answers `null` or `undefined` is a
`TypeError`.

The value is the octets, the host's `Uint8Array`, and the library defines no type for it. Every
array returned is new and the caller's, and every array given is read and not kept. An array given
must be a `Uint8Array` of the realm the library runs in: one made in an iframe or a `node:vm`
context is refused with a `TypeError`, as 1.0.0 refused it, unless it is given this realm's
`Uint8Array.prototype`, and `new Uint8Array(octets)` makes one that is read. What is a `Uint8Array`
is the kind the host made it as: a `Uint8ClampedArray`, a `Float64Array` or a `DataView` given
`Uint8Array.prototype` is none, and is refused so too. The encodings are the four strings of
`BYTES_ENCODINGS`. A minor version may add an encoding; a caller that matches every encoding keeps a
default case.

A format admits only some numbers of octets, and judges the number before it decodes anything:

```ts
const sha256 = bytesFormat({ length: 32 });
sha256.read('47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='); // 32 octets
sha256.tryRead('TWFu'); // undefined: 3 octets
sha256.read('TWFu'); // BytesConstraintError { constraint: 'LENGTH', count: 3, bound: 32 }
sha256.write(new Uint8Array(3)); // the same refusal
```

### A range of a text

Each read takes a range, `from` and `to` in UTF-16 units, as `String.prototype.slice` does, and
reads the text between them as it reads a text of that alone. The index of a refusal is into the
text as given, and not into the range:

```ts
STANDARD_BYTES_FORMAT.read('{"key":"TW-u"}', 8, 12); // BytesSyntaxError: … at index 10
STANDARD_BYTES_FORMAT.readString('{"key":"TWFu"}', 8, 12); // 'TWFu'
```

A range that is not within the text, whose `to` is before its `from`, or whose ends are not
integers, is a `RangeError` from every read, a quiet one included, and is not clamped.

### Padding left off

RFC 4648 §3.2 requires the padding "unless the specification referring to this document explicitly
states otherwise". RFC 9651's Byte Sequence and RFC 7515's base64url, which JWS and JWT write, state
otherwise. A format of base64 or base64url made with `allowMissingPadding: true` reads a last
quantum short of its padding as the padded quantum it stands for: two characters and one `=` or
none, or three and none.

```ts
const jws = bytesFormat({ encoding: 'BASE64URL', allowMissingPadding: true });
jws.read('eyJhbGciOiJIUzI1NiJ9'); // {"alg":"HS256"}, padded or not
jws.read('TQ'); // the octet 4d, as TQ== is
jws.write(jws.read('TWE')); // 'TWE=': a write pads always
```

| Text             | Without the option | With it                                                     |
| ---------------- | ------------------ | ----------------------------------------------------------- |
| `TWE`            | `LENGTH`           | `4d61`, as `TWE=`, and written `TWE=`                       |
| `TQ`, `TQ=`      | `LENGTH`           | `4d`, as `TQ==`                                             |
| `T`, `TWFuT`     | `LENGTH`           | `LENGTH`: a quantum of one character holds no octet         |
| `TWFuT=`         | `LENGTH`           | `PADDING` at 5, the `=` after the quantum's first character |
| `TQ===`, `TWE==` | `LENGTH`           | `TRAILING` at 4, the first `=` too many                     |

The option is off unless it is set, and off is RFC 4648's reading. A text of whole quanta is read
the same with it or without it. Under it, the length is judged first, and refuses a text of 4n + 1
code points that ends in no `=`; a text that ends in `=` is then judged from the left as without
the option, where a `=` that ends the text after two characters of a quantum stands for `==`. The
length options count the octets as without it, from the text's code points less the `=` that end
it, up to two. `bytesFormat` refuses the option set for base32 or base16 with a `RangeError`.

### A caller's refusal

A format given `readRefusal` throws what its functions answer in place of the library's errors,
and one given `writeRefusal` does the same for its writes. Each is an object of two functions. The
library's own are `BYTES_READ_REFUSAL` and `BYTES_WRITE_REFUSAL`, which a caller may spread to
replace one of the two:

| Function                                                               | Called for                                      |
| ---------------------------------------------------------------------- | ----------------------------------------------- |
| `readRefusal.syntax(text, from, to, format, reason, index)`            | a text a read is given that is not of it        |
| `readRefusal.length(text, from, to, format, constraint, count, bound)` | a number of octets of a read the options refuse |
| `writeRefusal.syntax(text, format, reason, index)`                     | a text `writeString` is given that is not of it |
| `writeRefusal.length(format, constraint, count, bound)`                | a number of octets the options refuse a write   |

A read's are handed the very text the read was given, and the range; `writeRefusal.syntax` is
handed the caller's text; `writeRefusal.length` is handed nothing of the octets or the text. Each
is handed the format that refused, whose `options` hold the encoding. `index` is `undefined` for
`LENGTH`. What a function answers is thrown, and no quiet form or check calls one.

```ts
const token = bytesFormat({
  encoding: 'BASE64URL',
  length: 32,
  readRefusal: {
    ...BYTES_READ_REFUSAL,
    length: (_text, _from, _to, _format, _constraint, count) =>
      new TokenError(`a token is 32 octets, and this is ${String(count)}`),
  },
});
```

### How long a text may be

| What is read or written | Default             | At most               | Counted in                                     |
| ----------------------- | ------------------- | --------------------- | ---------------------------------------------- |
| Any of the four         | 16,777,216 (16 MiB) | 134,217,728 (128 MiB) | octets decoded, and not characters of the text |

The bounds are this library's and no standard's. A format takes a longer text:

```ts
const format = bytesFormat({ maxLength: 64 * 1024 * 1024 });
format.read(text); // of up to 64 MiB of octets
bytesFormat({ length: 20 * 1024 * 1024 }); // an exact length needs no maxLength
```

A text of more octets than the greatest bound is for a decoder of one's own, read a piece at a
time. Where `length` is set and `maxLength` is not, the most is 134,217,728, and a text past it is
refused for `MAX_LENGTH` with that bound, and not for `LENGTH`.

The number of octets is known from the size of the text, in code points, and its padding, so a
text past the bound is refused before any of it is read, and may be of the encoding or not. It is
refused for the constraint `MAX_LENGTH`: a `BytesConstraintError`, whose message says
`16777217 octets are more than maxLength 16777216`. A write is bounded as a read is, so that what a
format writes it reads back.

A write of more octets than its `maxLength` is refused for `MAX_LENGTH` by their number, before any
text is made, under every option: past 128 MiB always. Every text a format writes fits in a
string: the longest, base16 of 128 MiB, is 268,435,456 UTF-16 units, and Node 24 and 26 hold
536,870,888 (`buffer.constants.MAX_STRING_LENGTH`). Octets past the host's longest typed array, or
a text past its longest string, are refused where they are made, by the host's `RangeError`, and no
read or write is asked of them.

## What it reads, and what it refuses

Each encoding reads its alphabet and nothing else: no space, no line break, no character of
another alphabet. The number of octets is judged first, then the length of the text, in code points,
and then its characters.

| Encoding    | Alphabet             | Padding                                                       | Case                                       |
| ----------- | -------------------- | ------------------------------------------------------------- | ------------------------------------------ |
| `BASE64`    | RFC 4648 §4, `+` `/` | required, to a multiple of 4, but under `allowMissingPadding` | as the alphabet                            |
| `BASE64URL` | RFC 4648 §5, `-` `_` | required, to a multiple of 4, but under `allowMissingPadding` | as the alphabet                            |
| `BASE32`    | RFC 4648 §6          | required, to a multiple of 8: 1, 3, 4 or 6 `=`, or none       | upper case only                            |
| `BASE16`    | RFC 4648 §8          | none                                                          | either, mixed included; written lower case |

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
default case.

Either error is a `BytesParserError`, the type `BytesSyntaxError | BytesConstraintError`, and
`isBytesParserError(e)` tells one from any other value: what catching every refusal of a read or a
write, and no other error, asks. `instanceof` narrows the union to each kind. No refusal of this
library is a limit, the kind no option moves: a `maxLength` may be raised to 128 MiB, and a text
past even that is refused as `MAX_LENGTH`, its `bound` the figure. A minor version may add a kind of
refusal, as it may a reason, so a caller that narrows over the kinds keeps a default arm.

```ts
try {
  bytesFormat({ length: 32 }).read(text);
} catch (e) {
  if (!isBytesParserError(e)) throw e;
  if (e instanceof BytesSyntaxError) report(e.reason, e.index);
  else if (e instanceof BytesConstraintError) report(e.constraint, e.bound);
  else report('refused');
}
```

A refusal holds nothing of the text, which is often a key or a token, and is safe to log. Its
message states the encoding, the reason, the index and a count, such as
`expected a base64 character at index 6`; no field of an error holds the text or a character of
it, and no error has a cause. A caller's refusal is handed the text, and what it keeps of it is the
caller's. A caller that shows the text quotes it itself,
with `quote` of [`@ltr8/unicode-units`](https://www.npmjs.com/package/@ltr8/unicode-units).

A check never throws for the value it is given, but what the caller's own code throws:
`isWritable` and `isWritableParts` answer `false` for what is no `Uint8Array`, and
`isWritableString` for what is no string, where the write of the same throws a `TypeError`. A
check and a write read a `Uint8Array` once, its buffer, offset and length through the host's own
`%TypedArray%` accessors, and each octet by index, so that what they judge is what they write and no
`length`, `subarray`, species or iterator of a subclass of the caller's is used. A view over a
detached buffer, and one out of its buffer's bounds, hold no octets, as a view of length 0 does,
and are written as the empty text. A proxy is no `Uint8Array`, a revoked one included, and an
`Array` of numbers is none either: a check answers `false` for each and a write throws a
`TypeError`.

A range is `from` and `to`, each a whole number or `undefined`, which is absent; `null` is a
`RangeError`. A range that is not one throws a `RangeError` from `isWritableParts`, as from every
read.

Each option is read once, where the format is made, and `format.options` states what was read of
every option but the two refusals. A refusal's methods are read once at the same place, and called
with the caller's object as `this`; a method changed after, or a getter that answers another
function, changes nothing of the format.

Every figure is a `number`, since every value one can take is a safe integer: an index, `from` and
`to`, a count of octets and a bound, the greatest a `maxLength` of 134,217,728. No figure is a
`bigint`. An absent index, of `LENGTH`, is `undefined`, where the Java's is -1.

## What 1.0.0's functions became

The format replaces the parser, and the functions of an encoding. Each removed function is a call
on a format:

| 1.0.0                                                          | Now                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `parseBytes(text, encoding)`                                   | `bytesFormat({ encoding }).read(text)`; of base64, `STANDARD_BYTES_FORMAT.read(text)`         |
| `tryParseBytes(text, encoding)`                                | `tryRead(text)` on a format                                                                   |
| `isValidBytes(text, encoding)`                                 | `isValid(text)` on a format                                                                   |
| `bytesRefusal(text, encoding)`, a refusal as data              | the error `read(text)` throws, whose fields state the same; `isValid(text)` where none is due |
| `bytesText(octets, encoding)`, not bounded                     | `write(octets)` on a format, bounded as a read is                                             |
| `bytesParser(encoding, options)`                               | `bytesFormat({ encoding, ...options })`                                                       |
| `parser.parse(text)`, `parser.tryParse(text)`                  | `read(text)`, `tryRead(text)`                                                                 |
| `parser.isValid(text)`                                         | `isValid(text)`                                                                               |
| `parser.refusal(text)`                                         | the error `read(text)` throws                                                                 |
| `parser.violation(octets)`, the constraint a write broke       | `isWritable(octets)`, whether a write succeeds; the constraint is the error `write` throws    |
| `parser.encoding`                                              | `format.options.encoding`                                                                     |
| `parser.options`, which held no `maxLength` under `length`     | `format.options`, every option resolved: `maxLength` is 134,217,728 under `length`            |
| `BytesParser`, `BytesParserOptions`                            | `BytesFormat`, `BytesFormatOptions` and `ResolvedBytesFormatOptions`                          |
| `BytesRefusal`, `BytesSyntaxRefusal`, `BytesConstraintRefusal` | none: a refusal is the error, and `readRefusal` and `writeRefusal` make a caller's own        |

The errors, `BytesSyntaxError` and `BytesConstraintError`, their reasons and constraints,
`BytesParserError` and `isBytesParserError` are unchanged.

## What this port does not do

- **Read octets as text.** The Java reads a range of ASCII octets as it reads a text; this port
  reads a string alone, as 1.0.0 did, and a caller with octets decodes them first.
- **Read into a caller's array.** The Java reads into an array and answers the index after the
  octets, and writes into one. Here a read answers a new `Uint8Array`, and
  `destination.set(format.read(text), offset)` puts it in place at the cost of one copy.
- **Count a text's octets.** The Java's `count` answers the octets a text holds under the format's
  option; here `read(text).length`, or the error's `count`, answers it.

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
