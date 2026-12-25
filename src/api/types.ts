// What the API returns (server/routes/*). Kept by hand, small on purpose.

import type { Level } from '../problems/xp';
import type { GradeReport } from '../grading/types';
import type { HintedScore } from '../grading/hints';

export interface ServerProblemRow {
  slug: string;
  solved: boolean;
  solvedAt: number | null;
  best: number;
  firstTry: number | null;
  solutionOpened: boolean;
  solutionFirst: boolean;
  submits: number;
  failedSubmits: number;
  xp: number;
}

export interface Me {
  user: { handle: string; displayName: string; avatarUrl: string | null } | null;
  stats?: { xp: number; solved: number; byDifficulty: { easy: number; medium: number; hard: number }; level: Level };
  rank?: number | null;
  importedAt?: number | null;
  progress?: Record<string, ServerProblemRow>;
}

export interface ServerAnswer {
  choice: string;
  correct: boolean;
  actual: string;
  explanation: string;
}

export interface ServerAttempt {
  id: string;
  slug: string;
  specVersion: number;
  seed: number | null;
  network: string | null;
  hints: Record<string, number>;
  hintTexts: Record<string, string[]>;
  answers: Record<string, ServerAnswer>;
  progress: ServerProblemRow | null;
  /** Private problems only: the public half of this attempt's variant (src/problems/publicHalf.ts). Unchecked JSON until parsed. */
  problem?: unknown;
}

export interface SubmitResult {
  report: GradeReport;
  hinted?: HintedScore;
  progress: ServerProblemRow;
  repeated?: boolean;
}

export interface LeaderboardRow {
  rank: number;
  /** null for a learner who hid their profile: the row stays, without a name or link. */
  handle: string | null;
  displayName: string;
  avatarUrl: string | null;
  xp: number;
  solved: number | null;
}

export interface ProblemStats {
  solves: number;
  problems: Record<string, { tried: number; solvers: number; acceptance: number | null }>;
}

export interface SubmissionSummary {
  id: string;
  slug: string;
  kind: 'network' | 'predict';
  source: 'submit' | 'import';
  passed: boolean;
  score: number;
  rawScore: number;
  max: number;
  engineVersion: string;
  at: number;
}

/** GET /users/:handle (server/routes/profiles.ts). */
export interface PublicProfile {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  memberSince: string;
  xp: number;
  level: Level;
  rank: number | null;
  solvedCount: number;
  problemCount: number;
  byDifficulty: { difficulty: 'easy' | 'medium' | 'hard'; solved: number; total: number }[];
  byTopic: { topic: string; solved: number; total: number }[];
  solved: { slug: string; title: string; difficulty: 'easy' | 'medium' | 'hard'; topic: string; day: string }[];
  /** Graded submits plus finished drill sets per UTC day, last 365 days; days without activity are left out. */
  activity: { day: string; n: number }[];
}

/** GET /me/profile: the owner's own view. */
export interface OwnProfile {
  profile: PublicProfile;
  visibility: 'public' | 'hidden';
  private: {
    submits: number;
    failedSubmits: number;
    acceptance: number | null;
    hintsUsed: number;
    solutionsOpened: number;
    unsolved: { slug: string; title: string; topic: string }[];
    xpByDay: { day: string; problem: number; practice: number }[];
    practice: { kind: string; sets: number; correct: number; xp: number; answered: number }[];
    /** The first test of each unit: the record (retakes never replace it). Absent from servers before unit tests. */
    unitTests?: { unit: number; correct: number; total: number; xp: number; day: string }[];
  };
}

/** GET /me/tutor (phase 8). */
export interface TutorUsage {
  enabled: boolean;
  perDay: number;
  left: number;
}

/** POST /attempts/:id/tutor (phase 8). */
export interface TutorAnswer {
  answer: string;
  left: number;
}

/** Phase 8 contests. */
export type ContestPhase = 'upcoming' | 'live' | 'ended';

export interface ContestSummary {
  slug: string;
  title: string;
  description: string;
  startsAt: string;
  durationMinutes: number;
  phase: ContestPhase;
  problemCount: number;
  entrants: number;
  entered: boolean;
}

export interface ContestProblem {
  slug: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
  points: number;
}

export interface ContestEntryView {
  startedAt: number;
  virtual: boolean;
  endsAt: number;
  open: boolean;
}

export interface ContestDetail {
  serverNow: number;
  contest: Omit<ContestSummary, 'entrants' | 'entered'> & { problems: ContestProblem[] | null };
  entry: ContestEntryView | null;
  mine: { slug: string; best: number; submits: number; attemptId: string | null }[] | null;
}

export interface ContestAttempt {
  id: string;
  contest: string;
  slug: string;
  specVersion: number;
  seed: number | null;
  network: string | null;
}

export interface ContestBoardRow {
  rank: number;
  handle: string | null;
  displayName: string;
  avatarUrl: string | null;
  virtual: boolean;
  points: number;
  penalty: number;
  sameNetworkAsAnother: boolean;
  problems: { slug: string; points: number; best: number; minutes: number | null; failedBefore: number }[];
}
