import { describe, expect, it } from 'vitest';
import { summarize, summaryLine } from './summary';
import type { TestResult } from './types';

const test = (pass: boolean, points: number): TestResult => ({
  id: `t${points}${pass}`,
  requirement: 'r',
  pass,
  shown: true,
  points,
  earned: pass ? points : 0,
  title: '',
  detail: '',
});

describe('summarize', () => {
  it('counts checks and weights points', () => {
    const s = summarize({ tests: [test(true, 4), test(true, 6), test(false, 2), test(true, 4), test(false, 4)] });
    expect(s).toEqual({ checks: 5, passed: 3, points: 20, earned: 14 });
    expect(summaryLine(s)).toBe('3/5 checks · 14/20 pts');
  });

  it('handles an empty report and singular words', () => {
    expect(summaryLine(summarize({ tests: [] }))).toBe('0/0 checks · 0/0 pts');
    expect(summaryLine(summarize({ tests: [test(false, 1)] }))).toBe('0/1 check · 0/1 pt');
  });
});
