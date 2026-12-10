# @ltr8/bytes

`@ltr8/bytes` is a TypeScript library for the base encodings of
[RFC 4648](https://www.rfc-editor.org/rfc/rfc4648): base64, base64url, base32 and base16, in which
octets are carried as text where only text can go.

It is the TypeScript port of the ltr8-bytes project, one library in several languages, whose hub
is [ltr8-io/ltr8-bytes](https://github.com/ltr8-io/ltr8-bytes). The documentation of the ltr8
libraries is published at https://ltr8.io.

The repository holds the build and no implementation yet, and nothing is released. The library is
being prepared within the TSON implementations for Java and TypeScript, and moves here once they
have confirmed it.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- No dependencies.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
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

Every port of the project answers the same questions, and the same version number means the same
answers in each, but for the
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
