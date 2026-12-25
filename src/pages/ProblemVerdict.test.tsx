// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { GradeReport, TestResult } from '../grading/types';
import { problemBySlug } from '../problems/catalog';
import { useProblemStore, variantOf } from '../store/problemStore';
import { TestRow, Verdict } from './ProblemPage';

const v = variantOf(problemBySlug('static-routes')!);

/** A submit report where the first `passing` tests pass. */
function report(passing: number, scope: GradeReport['scope'] = 'submit'): GradeReport {
  const tests: TestResult[] = v.tests.map((t, i) => ({
    id: t.id,
    requirement: t.requirement,
    pass: i < passing,
    shown: true,
    points: t.points,
    earned: i < passing ? t.points : 0,
    title: t.id,
    detail: 'no reply',
  }));
  const requirements = v.requirements.map((r) => {
    const mine = tests.filter((t) => t.requirement === r.id);
    return { id: r.id, earned: mine.reduce((n, t) => n + t.earned, 0), max: mine.reduce((n, t) => n + t.points, 0) };
  });
  const sum = (k: 'earned' | 'points') => tests.reduce((n, t) => n + t[k], 0);
  return { slug: v.slug, specVersion: 1, engineVersion: 'x', scope, score: sum('earned'), max: sum('points'), requirements, tests };
}

afterEach(() => {
  cleanup();
  useProblemStore.setState({ report: null, progress: {} });
});

describe('grade as weighted checks', () => {
  it('shows checks and points for a partial submit, and says XP needs every check', () => {
    const r = report(1);
    useProblemStore.setState({ report: r });
    render(<Verdict v={v} />);
    const first = v.tests[0]!.points;
    const all = v.tests.reduce((n, t) => n + t.points, 0);
    expect(screen.getByText(`1/${v.tests.length} checks · ${first}/${all} pts`)).toBeTruthy();
    expect(screen.getByText(/XP comes once every check passes/)).toBeTruthy();
  });

  it('shows what hints cost on a submit', () => {
    const r = report(v.tests.length);
    useProblemStore.setState({ report: r, progress: { [v.slug]: { last: { score: r.max - 3, max: r.max }, best: 0.9 } as never } });
    render(<Verdict v={v} />);
    expect(screen.getByText(/^Accepted\./)).toBeTruthy();
    expect(screen.getByText(new RegExp(`Hints cost 3 pts: ${r.max - 3}/${r.max} counts`))).toBeTruthy();
  });

  it('a hidden check shows only its points, earned or not', () => {
    const t = v.tests[0]!;
    render(
      <ol>
        <TestRow t={t} shown={false} result={{ ...report(0).tests[0]!, shown: false }} />
      </ol>,
    );
    expect(screen.getByText('Hidden test')).toBeTruthy();
    expect(screen.getByText(`0/${t.points} ${t.points === 1 ? 'pt' : 'pts'}`)).toBeTruthy();
    expect(screen.queryByText('no reply')).toBeNull();
  });
});
