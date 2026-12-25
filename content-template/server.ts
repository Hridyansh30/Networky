// The private content pack: what the server build swaps in for
// server/privateContent.ts (vite.worker.config.ts). Same exports, same types.
//
// Add a problem: write it in problems/ (one file per topic, like the public
// catalog), list it below, run `npm run test:private` in the networky folder.
// Never reuse or rename a slug, and bump a problem's version when its tests
// change. Bump CONTENT_PACK's version on every release, so /api/v1/meta shows
// which pack is live.

import type { ProblemSpec } from '../src/problems/spec';
import type { McqItem } from '../src/quiz/types';
import { sampleGateway } from './problems/sample';
import { SAMPLE_MCQS } from './quiz/sample';

export const PRIVATE_PROBLEMS: readonly ProblemSpec[] = [sampleGateway];

/** MCQs for unit practice and unit tests. Required, even if empty: the server build imports it. */
export const QUIZ_BANKS: readonly McqItem[] = [...SAMPLE_MCQS];

export const CONTENT_PACK: string = 'networky-private-content:0.1.0';
