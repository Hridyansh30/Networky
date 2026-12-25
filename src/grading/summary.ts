/**
 * A grade report as a rubric: how many checks passed and how many points they
 * earned. Every test is a weighted check, so "3/5 checks, 14/20 pts" says both
 * how close the network is and which parts matter most.
 *
 * Points here are the raw points, before hint costs. Hint costs are applied per
 * requirement by scoreWithHints, and XP still needs every check to pass (see
 * src/problems/xp.ts): partial points are feedback, not a record.
 */
import type { GradeReport } from './types';

export interface ReportSummary {
  checks: number;
  passed: number;
  points: number;
  earned: number;
}

export function summarize(report: Pick<GradeReport, 'tests'>): ReportSummary {
  let passed = 0;
  let points = 0;
  let earned = 0;
  for (const t of report.tests) {
    if (t.pass) passed++;
    points += t.points;
    earned += t.earned;
  }
  return { checks: report.tests.length, passed, points, earned };
}

/** "3/5 checks · 14/20 pts" */
export function summaryLine(s: ReportSummary): string {
  return `${s.passed}/${s.checks} ${s.checks === 1 ? 'check' : 'checks'} · ${s.earned}/${s.points} ${pts(s.points)}`;
}

export const pts = (n: number) => (n === 1 ? 'pt' : 'pts');
