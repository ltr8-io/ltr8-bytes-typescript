import { describe, expect, it } from 'vitest';
import { BYTES_FORMATS, judgeBytes } from './bytes.judge.js';
import { describeHubSuite, hubCases, runSuite } from './suite.js';

describeHubSuite('ltr8-bytes', BYTES_FORMATS, judgeBytes);

/** What the suite holds at the pinned commit: a case that goes missing is seen here. */
describe("the count of ltr8-bytes's cases", () => {
  const where = hubCases('ltr8-bytes');
  it.skipIf('missing' in where)('is 3,256 asked, and none skipped', () => {
    if ('missing' in where) return;
    const report = runSuite(where.directory, BYTES_FORMATS, () => []);
    expect([report.run, report.skipped]).toEqual([3256, 0]);
  });
});
