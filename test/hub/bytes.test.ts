import { BYTES_FORMATS, judgeBytes } from './bytes.judge.js';
import { type Counts, describeHubSuite } from './suite.js';

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 3256, skipped: {} };

describeHubSuite('ltr8-bytes', BYTES_FORMATS, judgeBytes, COUNTS);
