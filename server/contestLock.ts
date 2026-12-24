// Practice help is locked while a contest needs it locked.
//
// Its own file so that problems.ts and tutor.ts can use it without importing
// the contest routes (which import problems.ts: a cycle).

import type { Context } from 'hono';
import { contestBySlug, inWindow } from '../src/contests';
import type { AppEnv } from './env';
import { ApiError } from './http';

const MINUTE = 60_000;
/** The longest a contest window can be (validateContest). Older entries cannot be open. */
const LONGEST_WINDOW = 180 * MINUTE;

/**
 * The problems a learner is in a contest window for right now. Practice
 * hints, solutions and the tutor are refused for these (problems.ts,
 * tutor.ts): otherwise the practice page would be a free answer key.
 */
export async function lockedByContest(c: Context<AppEnv>, userId: string): Promise<Set<string>> {
  const now = c.var.deps.now();
  const { results } = await c.env.DB.prepare('SELECT * FROM contest_entries WHERE user_id = ? AND started_at > ?')
    .bind(userId, now - LONGEST_WINDOW - 1)
    .all<{ contest: string; started_at: number; virtual: number }>();
  const out = new Set<string>();
  for (const r of results) {
    const spec = contestBySlug(r.contest);
    if (spec && inWindow(spec, { startedAt: r.started_at, virtual: r.virtual === 1 }, now)) for (const p of spec.problems) out.add(p);
  }
  return out;
}

export async function refuseIfInContest(c: Context<AppEnv>, userId: string, slug: string) {
  if ((await lockedByContest(c, userId)).has(slug)) throw new ApiError(409, 'in_contest', 'This problem is part of a contest you are in. Hints, the solution and the tutor come back when your contest time is up.');
}

