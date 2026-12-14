import { BYTES_FORMATS, judgeBytes, LACKS } from './bytes.judge.js';
import { type Counts, describeHubSuite } from './suite.js';

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 3256, skipped: { octets: 549 } };

describeHubSuite('ltr8-bytes', BYTES_FORMATS, judgeBytes, COUNTS, {}, LACKS);
