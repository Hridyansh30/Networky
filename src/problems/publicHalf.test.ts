import { describe, expect, it } from 'vitest';
import { registry } from '../grading/checks';
import { PROBLEMS, problemBySlug } from './catalog';
import { instantiate } from './params';
import { checkPrivatePack } from './privatePack';
import { fromPublicProblem, hiddenTestId, HIDDEN_CHECK, LOCKED_HINT, publicProblemSchema, toPublicProblem } from './publicHalf';

const checks = registry();
const half = (slug: string, seed: number | null = null) => {
  const spec = problemBySlug(slug)!;
  return toPublicProblem(spec, instantiate(spec, seed ?? undefined), checks, seed);
};

describe('the public half of a problem', () => {
  // The open problems are public anyway, but they are 36 real problems of
  // every kind: if the conversion leaked on any of them, it would leak on a
  // private one too.
  it('keeps every secret of every open problem out, and Runs the same as the full spec', () => {
    const errors = checkPrivatePack(PROBLEMS, { seeds: [1, 99] }).filter((e) => !e.includes('an open problem already uses this slug'));
    expect(errors).toEqual([]);
  });

  it('replaces each hidden test by a numbered stub that keeps only requirement and points', () => {
    const pub = half('static-routes'); // medium: the two route tests are hidden
    expect(pub.tests).toEqual([
      expect.objectContaining({ id: 'pc1-to-pc2', visibility: 'shown' }),
      { id: hiddenTestId(0), requirement: 'there', points: 1, visibility: 'hidden', check: { kind: HIDDEN_CHECK, params: null } },
      expect.objectContaining({ id: 'pc2-to-pc1', visibility: 'shown' }),
      { id: hiddenTestId(1), requirement: 'back', points: 1, visibility: 'hidden', check: { kind: HIDDEN_CHECK, params: null } },
    ]);
  });

  it('fills a randomized problem for its seed and says which seed', () => {
    const pub = half('join-the-lan', 7);
    expect(pub.seed).toBe(7);
    expect(pub.randomized).toBe(true);
    expect(JSON.stringify(pub)).not.toMatch(/\{\{/);
    expect(pub.statement).toBe(instantiate(problemBySlug('join-the-lan')!, 7).statement);
  });

  it('drops predict explanations but keeps the questions', () => {
    const pub = half('predict-ping-vs-port');
    expect(pub.questions?.length).toBeGreaterThan(0);
    expect(pub.questions!.every((q) => !('explanation' in q))).toBe(true);
    const spec = fromPublicProblem(pub);
    expect(spec.questions!.every((q) => q.explanation === '')).toBe(true);
  });

  it('opens as a spec with locked hints, no solution, and the start network as a placeholder reference', () => {
    const pub = half('first-ping');
    const spec = fromPublicProblem(pub);
    expect(spec.publicHalf).toEqual(pub);
    expect(spec.requirements.every((r) => r.hints.every((h) => h === LOCKED_HINT))).toBe(true);
    expect(spec.solution).toBeUndefined();
    expect(spec.wrong).toEqual([]);
    expect(JSON.stringify(spec.reference({}))).toBe(JSON.stringify(spec.start({})));
    // Each call is a fresh copy: the page can't change the next one.
    expect(spec.start({})).not.toBe(spec.start({}));
  });

  it('refuses anything malformed: unknown format, extra fields, a bad network, a bad slug', () => {
    const pub = half('first-ping');
    expect(() => fromPublicProblem({ ...pub, format: 2 })).toThrow();
    expect(() => fromPublicProblem({ ...pub, solution: 'leaked' })).toThrow();
    expect(() => fromPublicProblem({ ...pub, network: '{"not":"a network"}' })).toThrow();
    expect(() => fromPublicProblem({ ...pub, slug: '../etc' })).toThrow();
    expect(() => fromPublicProblem({ ...pub, tests: [{ ...pub.tests[0], extra: 1 }] })).toThrow();
    expect(publicProblemSchema.safeParse(pub).success).toBe(true);
  });
});
