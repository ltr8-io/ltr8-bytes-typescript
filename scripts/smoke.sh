#!/usr/bin/env bash
# Packs the library, installs the archive into a throwaway project, and loads it as an ES module
# and as CommonJS. The tests run against src/, so nothing else finds an exports map wired wrong or
# a file the archive leaves out.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$ROOT"
# Packing builds first, and what the build prints shares stdout with the name npm prints, so the
# archive is found in the directory and not read from the output.
npm pack --silent --pack-destination "$WORK" >/dev/null

cd "$WORK"
npm init --yes >/dev/null
npm install --silent --no-audit --no-fund ./*.tgz

echo "==> the family alone"
# The archive installs itself and @ltr8/unicode-units, its one dependency, and nothing else.
test "$(ls node_modules | grep -v '^\.' | tr '\n' ' ')" = "@ltr8 " &&
  test "$(ls node_modules/@ltr8 | tr '\n' ' ')" = "bytes unicode-units " || {
  echo "smoke: the archive installed more than itself and @ltr8/unicode-units" >&2
  ls -R node_modules | head -20 >&2
  exit 1
}

cat > check.mjs <<'EOF'
import * as esm from '@ltr8/bytes';
import { createRequire } from 'node:module';

// The surface is what test/surface.test.ts lists, in both forms of the package.
const expected = [
  'BYTES_ENCODINGS',
  'BYTES_READ_REFUSAL',
  'BYTES_WRITE_REFUSAL',
  'BytesConstraintError',
  'BytesSyntaxError',
  'STANDARD_BYTES_FORMAT',
  'bytesFormat',
  'bytesOptionViolations',
  'isBytesParserError',
]
  .sort()
  .join();
if (Object.keys(esm).sort().join() !== expected) {
  throw new Error(`ESM: exports ${Object.keys(esm).join()}`);
}

const cjs = createRequire(import.meta.url)('@ltr8/bytes');
if (Object.keys(cjs).sort().join() !== expected) {
  throw new Error(`CommonJS: exports ${Object.keys(cjs).join()}`);
}

// Each form reads and writes, by its own format of no option.
for (const [form, bytes] of [['ESM', esm], ['CommonJS', cjs]]) {
  const format = bytes.bytesFormat({ encoding: 'BASE16' });
  if (format.write(format.read('4d616e')) !== '4d616e' || bytes.STANDARD_BYTES_FORMAT.read('TWFu').length !== 3) {
    throw new Error(`${form}: a format does not read and write`);
  }
}
EOF
echo "==> loads as an ES module and as CommonJS"
node check.mjs

echo "==> carries its licence and notice"
test -f node_modules/@ltr8/bytes/LICENSE
test -f node_modules/@ltr8/bytes/NOTICE

echo "smoke: OK"
