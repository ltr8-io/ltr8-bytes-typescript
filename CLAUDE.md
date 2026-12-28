# @ltr8/bytes — RFC 4648 base encodings

A TypeScript library for the base encodings of RFC 4648: base64, base64url, base32 and base16.
Its runtime dependencies are of the ltr8 family alone: it may depend on another ltr8 library, and
on nothing outside the family. It has one, `@ltr8/unicode-units`, which counts a text in code
points, and `scripts/smoke.sh` checks that the archive installs nothing but itself and that.

`README.md` is the account a consumer reads.

This repository is the TypeScript port of the ltr8-bytes project, one library in several
languages, managed from its hub, `../ltr8-bytes`
([ltr8-io/ltr8-bytes](https://github.com/ltr8-io/ltr8-bytes)). The hub holds what every port
shares:

- the issues, for every port: this repository takes none and keeps no list of outstanding work;
- `conformance/` — the suite that says the ports agree;
- `docs/surface.md` — each question's name in each language;
- `docs/differences.md` — the differences that are deliberate;
- `docs/releasing.md` — the rules every release keeps.

Five rules are the project's:

- **No port is the reference.** Where two ports differ is settled by RFC 4648, and never by what
  another port answers.
- **The value's type is the host's, where it has one.** A sequence of octets is answered with the
  platform's own type for it, preferably an immutable one, and no new type is defined beside it:
  the library parses strictly itself, answers with the platform's type, and adds what the type
  lacks as functions over it. Where the platform has no such type, or its type cannot hold the
  standard's value exactly, the library defines its own. The ports agree in their answers, not in
  their types.
- **A format refuses with a typed syntax exception** that carries a stable reason code and an
  index, and nothing returns null. The reason and the index are the contract between ports; the
  message is this port's own. A check that answers a boolean, with no exception, stands beside each
  read and write.
- **A change starts from an issue at the hub**, which a commit and a pull request name as
  `Refs ltr8-io/ltr8-bytes#N` and never close: an issue that names ports is closed at the hub,
  when its fix is released in every port it names. No issue is opened here, and no pull request is
  taken from outside the project (`CONTRIBUTING.md`): a change is made in every port at once.
- **The ports agree on `MAJOR.MINOR`, and the patch is this port's own.** Every port at one
  `MAJOR.MINOR` has the same surface and gives the same answers, but for the differences
  `docs/differences.md` lists. A minor or major version changes what a caller sees, and is released
  in every port together, on the owner's word; a port with nothing to change still releases the
  number. A patch is this port's alone: a fix to a defect against the suite, to the cost or to the
  build, or what npm alone needs for the packaging, that breaks no dependent. It changes no surface
  and no answer the suite asks for, and moves no other port's number. A prerelease is this port's
  own, `1.0.1-rc.0`, and claims no alignment.

The library was written in the TSON implementation for TypeScript,
`litterat/ltr8-io-tson-typescript`, and imported here with its tests; the commit that brought it
names its source in an `Imported-from:` trailer.

## Build

**This list is the CI job, in order** (`.github/workflows/ci.yml`).

```bash
./scripts/fetch-references.sh    # the hub's suite, at its pinned commit
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup, ESM + CJS + dts
npm run check:package    # publint + are-the-types-wrong
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

CI runs the job on Node 24, the oldest `package.json` admits, and on the newest released line.

`test/hub/` asks the library every case of the hub's conformance suite but those of octets, which it
skips, through every entry point it gives the case's format. `test/hub/suite.ts` is the reader: it
reads a suite to the contract in its `README.md`, at version 3 of the case format, and judges each
case. It holds nothing of this library, so that another TypeScript port whose hub is at version 3
copies it unchanged, with its own tests `test/hub/suite.test.ts` and `test/hub/engine.test.ts`;
its header says what a library's adapter gives. The copies may part until every TypeScript port
has moved. `test/hub/engine.test.ts` proves, by a small made-up library, each part of the contract
this library's suite does not reach, each by a wrong answer it fails. `test/hub/bytes.ts` is this
library's adapter: its four formats, their entry points, its refusals, the caller's refusals each
read and write is asked through as well, the figures a run comes to (`COUNTS`) and the commit
they are of (`PIN`), the package's exports the reader does not ask, each with why, and the
capabilities it declares (`DECLARED`).
`test/hub/bytes.test.ts` runs the suite through it, and proves by planted wrong answers each
comparison over this library's cases. Each case's judge tells a tally every entry point it asks,
and is faulted for one the case's shape requires and it did not ask, and for one it asked that the
shape does not require; the totals over the suite are held to exact figures, which change with the
pin. It finds the hub where `LTR8_HUB_BYTES` names a checkout, or in the directory `LTR8_HUBS`
names, or in `.references/hubs/`, or beside this repository. **A hub that is not found reads
green**: its cases skip unless `LTR8_REQUIRE_HUB_VECTORS` is set, as CI and the release set it.
The commit is pinned in `scripts/fetch-references.sh`, which writes it to `PIN` beside the cases;
the reader faults a checkout whose `PIN` is not the adapter's. Moving it is a change like any
other.

Packing builds first (`prepack`), so an archive made by `npm pack` or any publish holds the source
at hand, never a `dist/` left from an earlier build.

## A change

All work goes through a pull request: a branch off `main`, a pull request against `main`, and
nothing committed to `main` directly. A commit to a branch waits for nothing.

A pull request of code is assessed by an agent that did not write it, one given this repository
and the pull request and nothing else, and its assessment is a comment on the pull request. Code
is everything but prose: sources, tests, the build, the workflows and the scripts. A pull request
of documentation alone, the Markdown files, needs no assessment. The hub's manager merges, as a
merge commit, when the assessment is clean and CI is green for the head commit. A finding goes
back to the writer, and the pull request is assessed again.

Whoever writes a change does not assess it and does not merge it.

### Before a pull request

Run these and report the results; fix what fails.

1. **The CI job, every step and in its order** (Build): `npm ci` and never a fresh resolve,
   typecheck, lint, format, the tests, the build, `check:package`, the smoke test. Count the tests
   that ran from the test run's summary, and say which Node ran them: CI runs the Nodes this
   machine lacks.
2. **A fix's test fails without the fix.** Undo the source change in the working tree, rerun the
   new test, watch it fail, restore. Say in the report that you did. A test that passes either
   way guards nothing.
3. **Comments in every edited file say why, never what**: the ones the edit made untrue or
   unnecessary are deleted, and none was added to describe the change (Conventions).
4. **`README.md` says what the library now does.** A change a caller can see changes the README
   in the same pull request.
5. **This file's invariants are updated only if an invariant changed**, and each still names the
   test that holds it.
6. **A change to the surface is a change for its consumers.** `test/surface.test.ts` and
   `scripts/smoke.sh` list the exports exactly, and the hub's `docs/surface.md` names each. Until
   a version is published the names are free to change.
7. **Check the hub's open issues**, which are the outstanding work
   (`gh issue list -R ltr8-io/ltr8-bytes`). Ask of each "does this branch settle it, or make it
   false?", not only the issue the work started from, and name each one that it does in the
   report, for the manager. Closing an issue is the hub's.

### The pull request

1. The issue at the hub that the work starts from (`gh issue view <n> -R ltr8-io/ltr8-bytes`): the
   defect or the goal, with the reproduction, and the durable record of _why_. It exists before
   the work does. No issue is opened in this repository; where the work has none at the hub, say
   so and wait for it.
2. One commit, or the cadence the manager set; the message ends `Refs ltr8-io/ltr8-bytes#N`, then
   the co-author line. Never a closing keyword (`Closes`, `Fixes`, `Resolves`) against a hub
   issue, in the commit or in the pull request: it would close the issue at the merge, and an
   issue that names ports is closed when its fix is released in every port it names.
3. `git push -u origin <branch>`, then `gh pr create --base main`.
4. CI, matched to the head commit: `gh pr checks --watch` can return at once with the _previous_
   commit's finished run.

   ```
   SHA=$(git rev-parse HEAD)
   gh run list --commit "$SHA" --json databaseId,status,conclusion
   gh run watch <id> --exit-status        # never piped: a pipe reports the last command's status
   ```

   Report the pull request's link and the conclusion for that SHA, with each Node of the matrix.
   Then stop: the assessment and the merge are not the writer's.

A tag is no part of a change: pushing `v<version>` starts a release.

## Releasing

A release waits for the owner's word for that version, and it is the one thing here that does. It
goes to npm, and once published a version is permanent. No npm token is stored anywhere.
`.github/workflows/release.yml` stages a version and nothing more, and staging publishes nothing.

A minor or major version is the project's: every port releases it together, each by its own steps,
under the rules of the hub's `docs/releasing.md`. A patch is this port's own, and is released here
alone.

1. A pull request sets the version to the release, in `package.json` and `package-lock.json`
   alike (`npm version <version> --no-git-tag-version`), gives `CHANGELOG.md`'s section its version
   and day, and takes from the README that nothing is released, with the `npm install` line in its
   place. Once CI is green for its merge commit on `main`, matched by SHA, that commit is tagged
   `v<version>`, on the owner's word.
2. Pushing the tag runs the release workflow. It refuses a tag that is not `v` and the version
   `package.json` states, or whose commit is not on `main`, and an npm that cannot stage, runs the
   steps of the CI job, and ends with `npm stage publish --provenance`, under the tag `latest`, or
   `next` for a prerelease. npm holds the version and shows it to nobody.
3. The owner looks at what is held (`npm stage list @ltr8/bytes`,
   `npm stage download <stage-id>`) and publishes it with `npm stage approve <stage-id>`, or on
   npmjs.com; either asks for the owner's second factor. Nothing else publishes it.

The `npm stage` commands need npm 11.15.0 or later, the version they are new in. The workflow
stages with the npm its Node brings and installs none, so it states the same number (`needed`, in
the step that refuses) and stops before it builds anything where that npm is older.

The workflow is the package's trusted publisher only once the owner makes it so, and a package
that does not exist yet has none: the first version is staged by the owner, signed in. After it,
`npm trust github @ltr8/bytes --file release.yml --repo ltr8-io/ltr8-bytes-typescript
--allow-stage-publish` makes the workflow the trusted publisher. A workflow with no trusted
publisher fails its last step with E401.

## Conventions

- No runtime dependency outside the ltr8 family. Node 24 or later and current browsers: no Node
  built-in and no DOM API in `src/`, which `tsconfig.json`'s empty `types` enforces.
- Functions over plain data.
- **A comment says why, never what.** Present tense, current contract: no dates, no "used to", no
  "no longer". An edit deletes the comments it makes untrue.
- `src/index.ts` is the whole surface, an explicit list. Its comment, and that of each exported
  declaration, says what: what a caller may pass and what comes back.
- A behaviour is pinned by a test that asserts results exactly, and a fix's test is shown to fail
  without the fix.
- No literal control, BOM, NEL, LS or PS character and no lone surrogate in source or tests:
  `\uXXXX` escapes.
- `noUncheckedIndexedAccess` is on and non-null assertions are not used: an indexed read is
  written `?? 0` where the index is in bounds by construction.
- Dev dependencies are pinned exactly, so that a tool's release breaks no build. A change moves a
  pin.

## Invariants

Each is easy to break silently; the test that holds it is named.

- The runtime exports are exactly those `surface.test.ts` lists, in the ES module and in the
  CommonJS build alike (`surface.test.ts`, `scripts/smoke.sh`).
- **The text's length is judged before any character of it**, in code points, and only after the
  number of octets it would give (`reason.test.ts`, `equivalence.test.ts`).
- **A refusal's reason and index are the contract.** An index is in UTF-16 units of the text given,
  and a refusal that names no position has no `index` field at all (`reason.test.ts`,
  `refusal.test.ts`).
- **A caller's refusal is handed what the read or write was given**: a read's, the very text, the
  range and the format; a write's `syntax`, the caller's text and the format; a write's `length`,
  the format and the figures and nothing of the octets. What it answers is thrown, and no quiet
  form or check calls it (`refusal.test.ts`; `test/hub/` holds a read's and the adapter a
  write's).
- **A range is the text as given between `from` and `to`**, read as a text of that alone, with
  every index into the whole text; a range that is not one is a `RangeError` from every read, and
  is not clamped (`format.test.ts`, `reason.test.ts`, `test/hub/bytes.test.ts`).
- **What a format writes it reads back**: a write is held to the bound a read is, and
  `writeString` answers the text where `read` reads it and refuses it as `read` does
  (`format.test.ts`, `length.test.ts`).
- **Every refusal of a read or a write is a `BytesParserError`**, a `BytesSyntaxError` or a
  `BytesConstraintError`, which `isBytesParserError` tells from every other value, and a constraint
  carries the `bound` it held the text to (`parser-error.test.ts`). No refusal is a limit, the kind
  no option moves, and the hub's README lists none (`test/hub/bytes.test.ts`).
- **No host decoder is called.** `atob`, `Buffer` and `Uint8Array.fromBase64` each take texts RFC
  4648 does not write or refuse ones this library reads, and none gives an index. The typecheck
  keeps them out of `src/`: `tsconfig.json`'s empty `types` and its `lib` of ES2023 alone name none
  of them. That the answers are RFC 4648's is `equivalence.test.ts`'s, against an oracle of its own.
- **Non-canonical trailing bits are read, and written as zero** (`text.test.ts`).
- **The arrays are the caller's**: each read returns a new one, and none given is kept or changed
  (`text.test.ts`).
- **The number of octets is judged before the text is read**, from its size in code points and its
  padding, in the order minimum, maximum, exact length: a text refused for its number makes no
  array, whatever it holds. At most 16 MiB are read by default, and 128 MiB where `length` is set
  and `maxLength` is not (`format.test.ts`, `length.test.ts`).
- **`allowMissingPadding` reads base64 and base64url alone**: a text of whole quanta is read as
  without it, and the options count its octets as without it; it set for base32 or base16 makes no
  format (`missing-padding.test.ts`, `test/hub/bytes.test.ts`).
- **Options that admit no number of octets make no format**, and every violation is reported, in
  the order they are judged (`format.test.ts`).
- **A refusal holds nothing of the input**, which may be a key or a token: its message states the
  encoding, the reason, the index and a count, no field of an error holds the text or a character of
  it, and no error has a cause. It is safe to log whatever the text holds, and a caller that shows
  its text quotes it itself (`no-input.test.ts`, `refusal-message.test.ts`).
- **Every case of the hub's suite runs and passes, but those that hold octets to read**, which
  are skipped (`test/hub/bytes.test.ts`), and the reader fails each answer planted wrong
  (`test/hub/bytes.test.ts`, `test/hub/engine.test.ts`). Every read takes a `string`, so the port
  declares that it lacks the capability `octets`, and no other. Each case is asked of every read,
  raising and quiet and the check, of the text whole and of a range of a larger text, with the
  library's refusals and with a caller's; and its octets of every write, whole and as a range of a
  larger array. The run asserts how many cases run, how many are skipped, and how many times each
  entry point is asked. A failing case is a defect of the library or of the case, and either is an
  issue at the hub: neither the reader nor the case is bent to pass.
