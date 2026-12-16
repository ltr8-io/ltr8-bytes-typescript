import { describe, expect, it } from 'vitest';

import { BYTES_FORMATS, judgeBytes, LACKS } from './bytes.judge.js';
import { type Counts, describeHubSuite, hubCases, suiteLimits } from './suite.js';

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 3372, skipped: { octets: 555 } };

describeHubSuite('ltr8-bytes', BYTES_FORMATS, judgeBytes, COUNTS, {}, LACKS);

/**
 * The README's list of limits, mapped onto this library's kinds of refusal: it has no limit kind,
 * so the list is empty, and no case is refused for a limit.
 */
describe(`ltr8-bytes's limits`, () => {
  const where = hubCases('ltr8-bytes');
  it.skipIf('missing' in where)('are none, so no case is refused for one', () => {
    if ('missing' in where) return;
    expect(suiteLimits(where.directory)).toEqual([]);
  });
});
