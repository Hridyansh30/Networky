// The contest rules: windows, points, penalty and ranking. Pure functions.
//
// Scoring is ICPC's rule adapted to partial scores:
//   points  = sum over problems of round(problem points x best fraction)
//   penalty = sum over problems you scored on of
//             (minutes from YOUR start to your best submit) + 5 x (submits before it)
//   rank    = points high to low, then penalty low to high; equal both = equal rank.
// It rewards being right the first time over spamming Submit, and measures
// time from each entrant's own start, so a virtual entrant is timed fairly.

import type { Difficulty } from '../problems/spec';
import type { BoardRow, ContestPhase, ContestSpec, ContestSubmit, Entry, ProblemCell } from './types';

export const POINTS_BY_DIFFICULTY: Readonly<Record<Difficulty, number>> = { easy: 100, medium: 200, hard: 300 };
export const PENALTY_PER_FAIL = 5;
const MINUTE = 60_000;

export const startOf = (c: ContestSpec) => Date.parse(c.startsAt);
export const liveEndOf = (c: ContestSpec) => startOf(c) + c.durationMinutes * MINUTE;

export function phaseOf(c: ContestSpec, now: number): ContestPhase {
  if (now < startOf(c)) return 'upcoming';
  return now < liveEndOf(c) ? 'live' : 'ended';
}

/**
 * When an entrant's window closes. Live: when the contest ends, whenever
 * they joined (joining late costs time, as in a real contest). Virtual: a
 * full duration from their own start.
 */
export function windowEnd(c: ContestSpec, e: Pick<Entry, 'startedAt' | 'virtual'>): number {
  return e.virtual ? e.startedAt + c.durationMinutes * MINUTE : liveEndOf(c);
}

/** Can a submit at `now` count for this entry? */
export const inWindow = (c: ContestSpec, e: Pick<Entry, 'startedAt' | 'virtual'>, now: number) => now >= e.startedAt && now < windowEnd(c, e);

/**
 * Starting: allowed while live (a live entry) or after the end (a virtual
 * one), never before the start, and once per learner per contest.
 */
export function startDecision(c: ContestSpec, now: number, already: boolean): { ok: true; virtual: boolean } | { ok: false; reason: 'upcoming' | 'entered' } {
  if (already) return { ok: false, reason: 'entered' };
  const phase = phaseOf(c, now);
  if (phase === 'upcoming') return { ok: false, reason: 'upcoming' };
  return { ok: true, virtual: phase === 'ended' };
}

/** Builds the board from entries and their submits. Submits outside an entrant's window are ignored. */
export function board(c: ContestSpec, difficulties: Readonly<Record<string, Difficulty>>, entries: Entry[], submits: ContestSubmit[]): BoardRow[] {
  const byUser = new Map<string, ContestSubmit[]>();
  for (const s of submits) {
    const list = byUser.get(s.userId) ?? [];
    list.push(s);
    byUser.set(s.userId, list);
  }
  const rows = entries.map((e) => {
    const mine = (byUser.get(e.userId) ?? []).filter((s) => inWindow(c, e, s.at)).sort((a, b) => a.at - b.at);
    const problems: ProblemCell[] = c.problems.map((slug) => {
      const list = mine.filter((s) => s.slug === slug);
      const worth = POINTS_BY_DIFFICULTY[difficulties[slug] ?? 'easy'];
      let best = 0;
      let bestIndex = -1;
      list.forEach((s, i) => {
        if (s.fraction > best) {
          best = s.fraction;
          bestIndex = i;
        }
      });
      return {
        slug,
        best,
        points: Math.round(worth * best),
        failedBefore: bestIndex < 0 ? 0 : bestIndex,
        minutes: bestIndex < 0 ? null : Math.floor((list[bestIndex].at - e.startedAt) / MINUTE),
        submits: list.length,
      };
    });
    const points = problems.reduce((s, p) => s + p.points, 0);
    const penalty = problems.reduce((s, p) => s + (p.minutes === null ? 0 : p.minutes + PENALTY_PER_FAIL * p.failedBefore), 0);
    return { rank: 0, userId: e.userId, virtual: e.virtual, startedAt: e.startedAt, points, penalty, problems };
  });
  rows.sort((a, b) => b.points - a.points || a.penalty - b.penalty || a.startedAt - b.startedAt);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.points === r.points && prev.penalty === r.penalty ? prev.rank : i + 1;
  });
  return rows;
}

/** Problems for one contest must be gradable on the server and not predict problems. Returns what is wrong, empty when fine. */
export function validateContest(c: ContestSpec, problemType: (slug: string) => string | undefined): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.slug)) errors.push(`${c.slug}: slug must be lowercase words joined by dashes`);
  if (Number.isNaN(Date.parse(c.startsAt)) || !c.startsAt.endsWith('Z')) errors.push(`${c.slug}: startsAt must be an ISO time in UTC ending in Z`);
  if (c.durationMinutes < 30 || c.durationMinutes > 180) errors.push(`${c.slug}: duration must be 30 to 180 minutes`);
  if (c.problems.length < 3 || c.problems.length > 5) errors.push(`${c.slug}: a contest has 3 to 5 problems`);
  if (new Set(c.problems).size !== c.problems.length) errors.push(`${c.slug}: a problem is listed twice`);
  for (const p of c.problems) {
    const t = problemType(p);
    if (!t) errors.push(`${c.slug}: no problem ${p}`);
    else if (t === 'predict') errors.push(`${c.slug}: ${p} is a predict problem; contests take configure or troubleshoot problems`);
  }
  return errors;
}
