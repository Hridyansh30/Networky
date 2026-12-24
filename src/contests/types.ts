// Contests (phase 8): a fixed set of problems, a start time and a duration.
//
// Pure data and rules, like src/problems and src/drills: no React, no
// server, no clock of its own (every function takes `now`). The server
// (server/routes/contests.ts) and the pages both use these, so they can
// never disagree about who is still inside their window or how a board ranks.

export interface ContestSpec {
  /** Stable, in URLs and the database. Never reuse one. */
  slug: string;
  title: string;
  /** One or two sentences for the contest list. */
  description: string;
  /** When the live window opens, ISO 8601 in UTC, e.g. '2027-01-09T14:00:00Z'. */
  startsAt: string;
  /** How long each entrant has, live or virtual. */
  durationMinutes: number;
  /** Problem slugs, in the order shown. Configure or troubleshoot problems only. */
  problems: string[];
}

/** Where a contest is in its life, decided by the clock alone. */
export type ContestPhase = 'upcoming' | 'live' | 'ended';

/** One learner's entry: when THEIR clock started, and whether it was after the live window. */
export interface Entry {
  userId: string;
  startedAt: number;
  virtual: boolean;
}

/** A graded contest submit, as the board needs it. */
export interface ContestSubmit {
  userId: string;
  slug: string;
  /** Raw score / max score, 0 to 1. No hints in contests, so no hint cost. */
  fraction: number;
  at: number;
}

export interface ProblemCell {
  slug: string;
  /** Best fraction reached, 0 to 1. */
  best: number;
  points: number;
  /** Submits before the one that reached `best` (each costs PENALTY_PER_FAIL minutes). */
  failedBefore: number;
  /** Minutes from the entrant's start to the submit that reached `best`. */
  minutes: number | null;
  submits: number;
}

export interface BoardRow {
  rank: number;
  userId: string;
  virtual: boolean;
  startedAt: number;
  points: number;
  /** Penalty in minutes: time to each best submit + PENALTY_PER_FAIL per failed submit before it. */
  penalty: number;
  problems: ProblemCell[];
}
