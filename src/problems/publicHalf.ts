// The public half of a private problem: what the web app may know.
//
// A private problem's full spec (hidden tests, reference, wrong solutions,
// hints, written solution, predict explanations) lives only in the private
// content repo and the server build (docs/private-content.md). The web app
// gets this instead, as JSON from the server:
//
//   statement, requirements (text only), the SHOWN tests, the start network,
//   and for each hidden test only a stub: an opaque id, its requirement and
//   its points (so the Tests tab can say "3 hidden tests, 4 pt").
//
// Never in it: a hidden test's check or real id, a hint, the solution, the
// reference network, wrong solutions, predict explanations, the params
// function. toPublicProblem builds it from a concrete variant (one seed), so
// even the randomizer stays on the server. publicHalf.test.ts checks that
// none of the secret strings of a problem survive the conversion.
//
// The other direction, fromPublicProblem, turns the JSON back into a
// ProblemSpec the existing pages and stores can open. Run grades its shown
// tests in the browser exactly like an open problem; Submit, hints, the
// solution and predict answers go to the server, which has the full spec.

import { z } from 'zod';
import type { CheckRegistry } from '../grading/checks';
import type { TestCase } from '../grading/types';
import { deserialize, serialize } from '../model/serialize';
import { visibilityOf, type Difficulty, type ProblemSpec, type ProblemType } from './spec';

/** Bump when the shape changes; the client refuses formats it does not know. */
export const PUBLIC_FORMAT = 1;

/** The check kind of a hidden-test stub. It is never run: Run skips hidden tests and Submit grades on the server. */
export const HIDDEN_CHECK = 'hidden';

/** The id a hidden test has outside the server: its position among the hidden tests, so the real id says nothing. */
export const hiddenTestId = (n: number) => `hidden-${n + 1}`;

/** What every problem list shows. Enough to list, filter and count a private problem without loading it. */
export interface ProblemSummary {
  slug: string;
  version: number;
  title: string;
  topic: string;
  difficulty: Difficulty;
  type: ProblemType;
  randomized: boolean;
}

export interface PublicProblem extends ProblemSummary {
  format: typeof PUBLIC_FORMAT;
  statement: string;
  requirements: { id: string; text: string }[];
  /** Shown tests in full, then one stub per hidden test (check kind HIDDEN_CHECK, params null). */
  tests: TestCase[];
  /** Predict problems: the questions without their explanations. */
  questions?: { id: string; prompt: string; traffic: PredictTraffic; choices: Outcome[] }[];
  /** The start network and its layout, as a .networky file. */
  network: string;
  /** Randomized problems: the seed this variant was built from (the attempt's, or the public preview's). */
  seed: number | null;
}

const OUTCOMES = ['success', 'refused', 'unreachable', 'prohibited', 'ttl-exceeded', 'lost'] as const;
type Outcome = (typeof OUTCOMES)[number];
type PredictTraffic = { kind: 'ping'; from: string; to: string } | { kind: 'tcp'; from: string; to: string; port: number };

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const text = (max: number) => z.string().min(1).max(max);
const difficulty = z.enum(['easy', 'medium', 'hard']);
const type = z.enum(['configure', 'troubleshoot', 'predict']);

export const summarySchema = z
  .object({ slug: id, version: z.number().int().min(1), title: text(120), topic: text(40), difficulty, type, randomized: z.boolean() })
  .strict();

const traffic = z.union([
  z.object({ kind: z.literal('ping'), from: text(64), to: text(45) }).strict(),
  z.object({ kind: z.literal('tcp'), from: text(64), to: text(45), port: z.number().int().min(1).max(65535) }).strict(),
]);

/**
 * Strict: the server is trusted, but this is still input that ends up in the
 * page and in the grader, so it is checked like a .networky file is.
 */
export const publicProblemSchema = summarySchema
  .extend({
    format: z.literal(PUBLIC_FORMAT),
    statement: text(4000),
    requirements: z.array(z.object({ id, text: text(300) }).strict()).max(20),
    tests: z
      .array(
        z
          .object({
            id,
            requirement: id,
            points: z.number().int().min(1).max(100),
            visibility: z.enum(['shown', 'hidden']),
            check: z.object({ kind: z.string().min(1).max(40), params: z.unknown() }).strict(),
          })
          .strict(),
      )
      .max(60),
    questions: z
      .array(z.object({ id, prompt: text(400), traffic, choices: z.array(z.enum(OUTCOMES)).min(2).max(6) }).strict())
      .max(10)
      .optional(),
    network: z.string().max(200_000),
    seed: z.number().int().min(0).max(0xffffffff).nullable(),
  })
  .strict();

export function summaryOf(spec: ProblemSpec): ProblemSummary {
  return { slug: spec.slug, version: spec.version, title: spec.title, topic: spec.topic, difficulty: spec.difficulty, type: spec.type, randomized: !!spec.params };
}

/**
 * The public half of one concrete variant. `variant` must already be
 * instantiated (params.ts): its placeholders filled, `params` gone.
 */
export function toPublicProblem(spec: ProblemSpec, variant: ProblemSpec & { values: Readonly<Record<string, string | number>> }, checks: CheckRegistry, seed: number | null): PublicProblem {
  let hidden = 0;
  const tests: TestCase[] = variant.tests.map((t) =>
    visibilityOf(t, variant.difficulty, checks) === 'shown'
      ? { id: t.id, requirement: t.requirement, points: t.points, visibility: 'shown', check: t.check }
      : { id: hiddenTestId(hidden++), requirement: t.requirement, points: t.points, visibility: 'hidden', check: { kind: HIDDEN_CHECK, params: null } },
  );
  return {
    format: PUBLIC_FORMAT,
    ...summaryOf(spec),
    statement: variant.statement,
    requirements: variant.requirements.map((r) => ({ id: r.id, text: r.text })),
    tests,
    ...(variant.questions ? { questions: variant.questions.map((q) => ({ id: q.id, prompt: q.prompt, traffic: q.traffic, choices: [...q.choices] })) } : {}),
    network: serialize({ topology: variant.start(variant.values), layout: { ...(variant.layout ?? {}) } }),
    seed,
  };
}

/** A hint the browser does not have yet. The server sends the text when it is unlocked. */
export const LOCKED_HINT = '';

/**
 * A ProblemSpec the app can open, built from the public half. Throws on
 * anything malformed (unknown format, bad network): the caller shows an error
 * instead of opening a half-broken problem.
 *
 * What is missing is marked, not invented: hints are LOCKED_HINT until the
 * server sends them, `solution` stays undefined until it is opened, the
 * reference network is the start network until then, predict explanations
 * are empty until the answer is in. The problem store fills them in from the
 * server's answers (withServerParts).
 */
export function fromPublicProblem(json: unknown): ProblemSpec {
  const pub = publicProblemSchema.parse(json) as PublicProblem;
  const file = deserialize(pub.network);
  return {
    slug: pub.slug,
    version: pub.version,
    title: pub.title,
    topic: pub.topic,
    difficulty: pub.difficulty,
    type: pub.type,
    statement: pub.statement,
    requirements: pub.requirements.map((r) => ({ ...r, hints: [LOCKED_HINT, LOCKED_HINT, LOCKED_HINT] })),
    tests: pub.tests,
    ...(pub.questions ? { questions: pub.questions.map((q) => ({ ...q, explanation: '' })) } : {}),
    layout: file.layout,
    start: () => structuredClone(file.topology),
    reference: () => structuredClone(file.topology),
    wrong: [],
    publicHalf: pub,
  };
}

/** True for a problem the browser only has the public half of. */
export const isPrivateSpec = (spec: Pick<ProblemSpec, 'publicHalf'>): boolean => !!spec.publicHalf;
