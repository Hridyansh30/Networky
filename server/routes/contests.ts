// Contests: start, solve, submit, board. Rules live in src/contests (pure);
// this file only stores and reads.
//
// The server's clock is the only clock. The page's timer is a display: a
// submit is accepted or refused by `inWindow(...)` here, never by the client.
//
// Same rule as the practice judge: the client says what it did (here is my
// network), the server decides what it is worth. No route accepts a score,
// a seed or a start time.

import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { board, contestBySlug, CONTESTS, inWindow, phaseOf, POINTS_BY_DIFFICULTY, startDecision, windowEnd, type ContestSpec, type ContestSubmit, type Entry } from '../../src/contests';
import { grade } from '../../src/grading/grade';
import { deserialize } from '../../src/model/serialize';
import type { Topology } from '../../src/model/types';
import type { Difficulty } from '../../src/problems/spec';
import { requireUser } from '../auth';
import { judgeProblem, variantOf } from '../content';
import type { AppEnv, SessionUser } from '../env';
import { ApiError, newId, readJson } from '../http';
import { networkHash, redact } from '../judge';
import { LIMITS } from './problems';

const MINUTE = 60_000;
const submissionId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'must be a UUID');

interface EntryRow {
  contest: string;
  user_id: string;
  started_at: number;
  virtual: number;
}
interface ContestAttemptRow {
  id: string;
  contest: string;
  user_id: string;
  slug: string;
  spec_version: number;
  seed: number | null;
  network: string | null;
}

const toEntry = (r: EntryRow): Entry => ({ userId: r.user_id, startedAt: r.started_at, virtual: r.virtual === 1 });

function contestOr404(slug: string): ContestSpec {
  const c = contestBySlug(slug);
  if (!c) throw new ApiError(404, 'not_found', 'No such contest.');
  return c;
}

function difficulties(c: ContestSpec): Record<string, Difficulty> {
  return Object.fromEntries(c.problems.map((s) => [s, judgeProblem(s)?.difficulty ?? 'easy']));
}

async function entryOf(c: Context<AppEnv>, contest: string, userId: string): Promise<Entry | null> {
  const r = await c.env.DB.prepare('SELECT * FROM contest_entries WHERE contest = ? AND user_id = ?').bind(contest, userId).first<EntryRow>();
  return r ? toEntry(r) : null;
}

/** What the contest page shows. The problem list stays hidden until the start. */
function contestView(spec: ContestSpec, now: number) {
  const phase = phaseOf(spec, now);
  return {
    slug: spec.slug,
    title: spec.title,
    description: spec.description,
    startsAt: spec.startsAt,
    durationMinutes: spec.durationMinutes,
    phase,
    problemCount: spec.problems.length,
    problems:
      phase === 'upcoming'
        ? null
        : spec.problems.map((s) => {
            const p = judgeProblem(s)!;
            return { slug: s, title: p.title, difficulty: p.difficulty, topic: p.topic, points: POINTS_BY_DIFFICULTY[p.difficulty] };
          }),
  };
}

async function loadContestAttempt(c: Context<AppEnv>, user: SessionUser, id: string) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new ApiError(404, 'not_found', 'No such attempt.');
  const a = await c.env.DB.prepare('SELECT * FROM contest_attempts WHERE id = ? AND user_id = ?').bind(id, user.id).first<ContestAttemptRow>();
  if (!a) throw new ApiError(404, 'not_found', 'No such attempt.');
  const spec = contestBySlug(a.contest);
  const problem = judgeProblem(a.slug);
  if (!spec || !problem) throw new ApiError(404, 'not_found', 'This contest or problem no longer exists.');
  if (problem.version !== a.spec_version) throw new ApiError(409, 'stale_attempt', 'This problem changed since the contest started.');
  const entry = await entryOf(c, a.contest, user.id);
  if (!entry) throw new ApiError(404, 'not_found', 'No such attempt.');
  return { attempt: a, spec, entry, variant: variantOf(problem, a.seed) };
}

const closed = () => new ApiError(409, 'window_closed', 'Your contest time is up. The board still counts everything you submitted in time.');

export const contestRoutes = new Hono<AppEnv>()
  .get('/contests', async (c) => {
    const now = c.var.deps.now();
    const { results } = await c.env.DB.prepare('SELECT contest, COUNT(*) AS n FROM contest_entries GROUP BY contest').all<{ contest: string; n: number }>();
    const counts = new Map(results.map((r) => [r.contest, r.n]));
    const mine = c.var.user
      ? new Set((await c.env.DB.prepare('SELECT contest FROM contest_entries WHERE user_id = ?').bind(c.var.user.id).all<{ contest: string }>()).results.map((r) => r.contest))
      : new Set<string>();
    return c.json({
      serverNow: now,
      contests: CONTESTS.map((s) => {
        const { problems: _hidden, ...v } = contestView(s, now);
        return { ...v, entrants: counts.get(s.slug) ?? 0, entered: mine.has(s.slug) };
      }),
    });
  })

  .get('/contests/:slug', async (c) => {
    const spec = contestOr404(c.req.param('slug'));
    const now = c.var.deps.now();
    const user = c.var.user;
    const entry = user ? await entryOf(c, spec.slug, user.id) : null;
    let mine: { slug: string; best: number; submits: number; attemptId: string | null }[] | null = null;
    if (user && entry) {
      const { results: subs } = await c.env.DB.prepare('SELECT slug, raw_score, max_score, created_at FROM contest_submissions WHERE contest = ? AND user_id = ?')
        .bind(spec.slug, user.id)
        .all<{ slug: string; raw_score: number; max_score: number; created_at: number }>();
      const { results: atts } = await c.env.DB.prepare('SELECT id, slug FROM contest_attempts WHERE contest = ? AND user_id = ?').bind(spec.slug, user.id).all<{ id: string; slug: string }>();
      mine = spec.problems.map((slug) => {
        const list = subs.filter((s) => s.slug === slug && inWindow(spec, entry, s.created_at));
        return { slug, best: Math.max(0, ...list.map((s) => (s.max_score ? s.raw_score / s.max_score : 0))), submits: list.length, attemptId: atts.find((a) => a.slug === slug)?.id ?? null };
      });
    }
    return c.json({
      serverNow: now,
      contest: contestView(spec, now),
      entry: entry ? { startedAt: entry.startedAt, virtual: entry.virtual, endsAt: windowEnd(spec, entry), open: inWindow(spec, entry, now) } : null,
      mine,
    });
  })

  .post('/contests/:slug/start', async (c) => {
    const user = requireUser(c);
    const spec = contestOr404(c.req.param('slug'));
    const now = c.var.deps.now();
    const d = startDecision(spec, now, !!(await entryOf(c, spec.slug, user.id)));
    if (!d.ok) throw d.reason === 'upcoming' ? new ApiError(409, 'not_started', 'This contest has not started yet.') : new ApiError(409, 'already_entered', 'You already entered this contest.');
    // The primary key settles a race between two Start clicks: the first wins.
    await c.env.DB.prepare('INSERT INTO contest_entries (contest, user_id, started_at, virtual) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(spec.slug, user.id, now, d.virtual ? 1 : 0).run();
    const entry = (await entryOf(c, spec.slug, user.id))!;
    return c.json({ entry: { startedAt: entry.startedAt, virtual: entry.virtual, endsAt: windowEnd(spec, entry), open: inWindow(spec, entry, now) } }, 201);
  })

  /** Get or create your attempt at one contest problem. The seed is drawn here, once. */
  .post('/contests/:slug/problems/:problem/attempt', async (c) => {
    const user = requireUser(c);
    const spec = contestOr404(c.req.param('slug'));
    const slug = c.req.param('problem');
    if (!spec.problems.includes(slug)) throw new ApiError(404, 'not_found', 'This problem is not in the contest.');
    const problem = judgeProblem(slug)!;
    const entry = await entryOf(c, spec.slug, user.id);
    if (!entry) throw new ApiError(403, 'not_entered', 'Start the contest first.');
    const db = c.env.DB;
    let a = await db.prepare('SELECT * FROM contest_attempts WHERE contest = ? AND user_id = ? AND slug = ?').bind(spec.slug, user.id, slug).first<ContestAttemptRow>();
    if (!a) {
      const now = c.var.deps.now();
      if (!inWindow(spec, entry, now)) throw closed();
      const seed = problem.params ? new DataView(c.var.deps.randomBytes(4).buffer).getUint32(0) : null;
      await db
        .prepare('INSERT INTO contest_attempts (id, contest, user_id, slug, spec_version, seed, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .bind(newId(c), spec.slug, user.id, slug, problem.version, seed, now, now)
        .run();
      a = (await db.prepare('SELECT * FROM contest_attempts WHERE contest = ? AND user_id = ? AND slug = ?').bind(spec.slug, user.id, slug).first<ContestAttemptRow>())!;
    }
    return c.json({ attempt: { id: a.id, contest: spec.slug, slug, specVersion: a.spec_version, seed: a.seed, network: a.network } });
  })

  .put('/contest-attempts/:id/network', async (c) => {
    const user = requireUser(c);
    const { attempt, spec, entry } = await loadContestAttempt(c, user, c.req.param('id'));
    const now = c.var.deps.now();
    if (!inWindow(spec, entry, now)) throw closed();
    const body = await readJson(c, z.object({ network: z.string().max(LIMITS.bodyBytes) }).strict(), LIMITS.bodyBytes + 1024);
    try {
      deserialize(body.network);
    } catch (e) {
      throw new ApiError(400, 'bad_network', (e as Error).message);
    }
    await c.env.DB.prepare('UPDATE contest_attempts SET network = ?, updated_at = ? WHERE id = ?').bind(body.network, now, attempt.id).run();
    return c.body(null, 204);
  })

  .post('/contest-attempts/:id/submissions', async (c) => {
    const user = requireUser(c);
    const { attempt, spec, entry, variant } = await loadContestAttempt(c, user, c.req.param('id'));
    const body = await readJson(c, z.object({ submissionId, network: z.string().max(LIMITS.bodyBytes) }).strict(), LIMITS.bodyBytes + 1024);
    const db = c.env.DB;
    const id = body.submissionId.toLowerCase();
    const earlier = await db.prepare('SELECT user_id, report FROM contest_submissions WHERE id = ?').bind(id).first<{ user_id: string; report: string }>();
    if (earlier) {
      if (earlier.user_id !== user.id) throw new ApiError(409, 'id_taken', 'That submission id is already used.');
      return c.json({ report: JSON.parse(earlier.report), repeated: true });
    }
    const now = c.var.deps.now();
    if (!inWindow(spec, entry, now)) throw closed();
    const recent = await db.prepare('SELECT COUNT(*) AS n FROM contest_submissions WHERE user_id = ? AND created_at > ?').bind(user.id, now - MINUTE).first<{ n: number }>();
    if ((recent?.n ?? 0) >= LIMITS.submitsPerMinute) throw new ApiError(429, 'too_many_submits', `At most ${LIMITS.submitsPerMinute} submits a minute. Run is free and instant.`);

    let topology: Topology;
    try {
      topology = deserialize(body.network).topology;
    } catch (e) {
      throw new ApiError(400, 'bad_network', (e as Error).message);
    }
    const allowed = Math.min(LIMITS.maxDevices, Object.keys(variant.start(variant.values).devices).length + LIMITS.extraDevices);
    if (Object.keys(topology.devices).length > allowed) throw new ApiError(400, 'too_many_devices', `This problem allows at most ${allowed} devices.`);

    const report = grade(topology, variant, { scope: 'submit', seed: attempt.seed ?? undefined });
    const visible = redact(report);
    const hash = await networkHash(topology);
    await db.batch([
      db
        .prepare(
          `INSERT INTO contest_submissions (id, contest, user_id, attempt_id, slug, raw_score, max_score, passed, network_hash, report, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        )
        .bind(id, spec.slug, user.id, attempt.id, attempt.slug, report.score, report.max, report.score === report.max && report.max > 0 ? 1 : 0, hash, JSON.stringify(visible), now),
      db.prepare('UPDATE contest_attempts SET network = ?, updated_at = ? WHERE id = ?').bind(body.network, now, attempt.id),
    ]);
    return c.json({ report: visible });
  })

  .get('/contests/:slug/board', async (c) => {
    const spec = contestOr404(c.req.param('slug'));
    const db = c.env.DB;
    const { results: entries } = await db
      .prepare(
        `SELECT e.*, u.handle, u.display_name, u.avatar_url, u.profile_visibility FROM contest_entries e JOIN users u ON u.id = e.user_id
          WHERE e.contest = ? AND u.banned_at IS NULL`,
      )
      .bind(spec.slug)
      .all<EntryRow & { handle: string; display_name: string; avatar_url: string | null; profile_visibility: string }>();
    const { results: subs } = await db
      .prepare('SELECT user_id, slug, raw_score, max_score, passed, network_hash, created_at FROM contest_submissions WHERE contest = ?')
      .bind(spec.slug)
      .all<{ user_id: string; slug: string; raw_score: number; max_score: number; passed: number; network_hash: string; created_at: number }>();
    const submits: ContestSubmit[] = subs.map((s) => ({ userId: s.user_id, slug: s.slug, fraction: s.max_score ? s.raw_score / s.max_score : 0, at: s.created_at }));
    const rows = board(spec, difficulties(spec), entries.map(toEntry), submits);

    // Copy detection: two entrants whose passing networks hash the same on a
    // problem. Shown as a flag for review, never a verdict (two learners can
    // honestly type the same fix on a small problem).
    const owners = new Map<string, Set<string>>();
    for (const s of subs) if (s.passed) owners.set(`${s.slug} ${s.network_hash}`, (owners.get(`${s.slug} ${s.network_hash}`) ?? new Set()).add(s.user_id));
    const flagged = new Set([...owners.values()].filter((u) => u.size > 1).flatMap((u) => [...u]));

    const who = new Map(entries.map((e) => [e.user_id, e]));
    c.header('Cache-Control', 'public, max-age=30');
    return c.json({
      contest: spec.slug,
      rows: rows.map((r) => {
        const u = who.get(r.userId)!;
        const hidden = u.profile_visibility === 'hidden';
        return {
          rank: r.rank,
          handle: hidden ? null : u.handle,
          displayName: hidden ? 'Hidden learner' : u.display_name,
          avatarUrl: hidden ? null : u.avatar_url,
          virtual: r.virtual,
          points: r.points,
          penalty: r.penalty,
          sameNetworkAsAnother: flagged.has(r.userId),
          problems: r.problems.map((p) => ({ slug: p.slug, points: p.points, best: p.best, minutes: p.minutes, failedBefore: p.failedBefore })),
        };
      }),
    });
  });
