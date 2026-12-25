// Which problems the server knows, and the parts of them a client may see.
//
// Two kinds of problem:
//   open     the first 36: their full spec (hidden tests, reference, hints)
//            is in the public repo and the web bundle, by the decision
//            recorded in the phase 6 design.
//   private  everything written since: the full spec lives in the private
//            content repo, which only the server build includes
//            (server/privateContent.ts, docs/private-content.md). The web
//            app gets the public half (src/problems/publicHalf.ts) from the
//            routes in routes/problems.ts.

import { PROBLEMS, problemBySlug } from '../src/problems/catalog';
import { registry } from '../src/grading/checks';
import { instantiate } from '../src/problems/params';
import { summaryOf, toPublicProblem, type ProblemSummary, type PublicProblem } from '../src/problems/publicHalf';
import type { Difficulty, ProblemSpec } from '../src/problems/spec';
import { XP_BY_DIFFICULTY } from '../src/problems/xp';
import { mcqItemSchema, type McqItem } from '../src/quiz/types';
import { CONTENT_PACK, PRIVATE_PROBLEMS, QUIZ_BANKS } from './privateContent';

export { CONTENT_PACK };

// A private problem may not reuse an open problem's slug: the browser already
// has the open one's full spec, so "private" would be a lie. The content
// pack's own tests check this too; dropping it here keeps a bad pack from
// shadowing an open problem in production.
const PRIVATE = new Map(PRIVATE_PROBLEMS.filter((p) => !problemBySlug(p.slug)).map((p) => [p.slug, p]));
const PRIVATE_LIST = [...PRIVATE.values()];

/** Every problem the judge grades: open ones from the catalog, then private ones. */
export function judgeProblem(slug: string): ProblemSpec | undefined {
  return problemBySlug(slug) ?? PRIVATE.get(slug);
}

export function allJudgeProblems(): readonly ProblemSpec[] {
  return [...PROBLEMS, ...PRIVATE_LIST];
}

export const isPrivateProblem = (slug: string): boolean => PRIVATE.has(slug);

/** The private problems, for the Problems page: no statement, nothing secret. */
export function privateSummaries(): ProblemSummary[] {
  return PRIVATE_LIST.map(summaryOf);
}

/**
 * The seed of the variant anyone may look at before starting an attempt
 * (a guest, or a page opened before signing in). An attempt draws its own.
 */
export const PREVIEW_SEED = 1;

const CHECKS = registry();

/** The public half of a private problem for one seed (null for problems without random numbers). */
export function publicHalfOf(spec: ProblemSpec, seed: number | null): PublicProblem {
  const s = spec.params ? (seed ?? PREVIEW_SEED) : null;
  return toPublicProblem(spec, variantOf(spec, s), CHECKS, s);
}

export type Variant = ReturnType<typeof instantiate>;

export function variantOf(spec: ProblemSpec, seed: number | null): Variant {
  return instantiate(spec, seed ?? undefined);
}

export const xpBase = (d: Difficulty) => XP_BY_DIFFICULTY[d];
export const isPredict = (spec: ProblemSpec) => spec.type === 'predict';

// The MCQ banks. A bad item (fails the schema, or reuses an id) is dropped
// rather than served: the pack's own tests (checkQuizBank) fail on it first,
// this only keeps a broken release from showing a broken question.
const BANK = new Map<string, McqItem>();
for (const item of QUIZ_BANKS) if (!BANK.has(item.id) && mcqItemSchema.safeParse(item).success) BANK.set(item.id, item);
const BANK_LIST = [...BANK.values()];

export const quizBank = (): ReadonlyMap<string, McqItem> => BANK;
export const quizItems = (): readonly McqItem[] => BANK_LIST;
