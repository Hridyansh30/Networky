// Contests on the server: entering, the clock, submits, the board, and the
// practice locks that stop the practice page from being an answer key.
import { describe, expect, it } from 'vitest';
import { contestBySlug, liveEndOf } from '../../src/contests';
import { serialize } from '../../src/model/serialize';
import { problemBySlug } from '../../src/problems/catalog';
import { instantiate } from '../../src/problems/params';
import { harness, type Browser, type Harness } from './harness';

const SPEC = contestBySlug('round-1')!;
const T0 = Date.parse(SPEC.startsAt);
const MIN = 60_000;

function atStart(): Harness {
  const h = harness();
  h.clock.now = T0 + MIN;
  return h;
}

async function user(h: Harness, handle: string) {
  const b = h.browser();
  await b.signIn(handle);
  return b;
}

async function openProblem(b: Browser, slug: string) {
  const r = await b.json(`/api/v1/contests/round-1/problems/${slug}/attempt`, { method: 'POST', json: {} });
  return r;
}

/** The reference (correct) network for a contest attempt's own variant. */
function solved(slug: string, seed: number | null) {
  const v = instantiate(problemBySlug(slug)!, seed ?? undefined);
  return serialize({ topology: v.reference(v.values), layout: {} });
}
function unsolved(slug: string, seed: number | null) {
  const v = instantiate(problemBySlug(slug)!, seed ?? undefined);
  return serialize({ topology: v.start(v.values), layout: {} });
}

const submit = (b: Browser, attemptId: string, network: string) => b.json(`/api/v1/contest-attempts/${attemptId}/submissions`, { json: { submissionId: crypto.randomUUID(), network } });

describe('contests: list and entering', () => {
  it('hides the problem list until the start and refuses an early start', async () => {
    const h = harness();
    h.clock.now = T0 - MIN;
    const b = await user(h, 'ada');
    const list = (await b.json('/api/v1/contests')).body;
    expect(list.contests[0]).toMatchObject({ slug: 'round-1', phase: 'upcoming', entrants: 0, entered: false, problemCount: 4 });
    expect(list.contests[0].problems).toBeUndefined();
    expect((await b.json('/api/v1/contests/round-1')).body.contest.problems).toBeNull();
    expect((await b.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} })).body.error).toBe('not_started');
  });

  it('starts once, live during the window and virtual after it', async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    const r = await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    expect(r.status).toBe(201);
    expect(r.body.entry).toMatchObject({ startedAt: T0 + MIN, virtual: false, endsAt: liveEndOf(SPEC), open: true });
    expect((await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} })).body.error).toBe('already_entered');

    h.clock.now = liveEndOf(SPEC) + 86_400_000;
    const bo = await user(h, 'bo');
    const v = (await bo.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} })).body.entry;
    expect(v).toMatchObject({ virtual: true, endsAt: h.clock.now + SPEC.durationMinutes * MIN, open: true });
    expect((await bo.json('/api/v1/contests')).body.contests[0]).toMatchObject({ phase: 'ended', entrants: 2, entered: true });
  });

  it('guests can read contests and boards but not enter', async () => {
    const h = atStart();
    const g = h.browser();
    expect((await g.json('/api/v1/contests/round-1')).body.contest.problems).toHaveLength(4);
    expect((await g.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} })).status).toBe(401);
    expect((await g.json('/api/v1/contests/round-1/board')).body.rows).toEqual([]);
    expect((await g.json('/api/v1/contests/nope')).status).toBe(404);
  });
});

describe('contests: attempts and submits', () => {
  it('needs an entry; gives every entrant their own seed on randomized problems', async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    expect((await openProblem(ada, 'join-the-lan')).body.error).toBe('not_entered');
    await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const bo = await user(h, 'bo');
    await bo.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const a1 = (await openProblem(ada, 'join-the-lan')).body.attempt;
    const a2 = (await openProblem(ada, 'join-the-lan')).body.attempt;
    const b1 = (await openProblem(bo, 'join-the-lan')).body.attempt;
    expect(a2.id).toBe(a1.id); // get-or-create: the seed never changes
    expect(typeof a1.seed).toBe('number');
    expect(b1.seed).not.toBe(a1.seed);
    expect((await openProblem(ada, 'missing-gateway')).body.attempt.seed).toBeNull();
    expect((await openProblem(ada, 'first-ping')).status).toBe(404);
  });

  it('grades on the server, gives no XP, and refuses submits after the window', async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const a = (await openProblem(ada, 'missing-gateway')).body.attempt;
    h.clock.now += 9 * MIN;
    const bad = await submit(ada, a.id, unsolved('missing-gateway', a.seed));
    expect(bad.status).toBe(200);
    expect(bad.body.report.score).toBeLessThan(bad.body.report.max);
    h.clock.now += 3 * MIN;
    const good = await submit(ada, a.id, solved('missing-gateway', a.seed));
    expect(good.body.report.score).toBe(good.body.report.max);

    // Practice is untouched: no XP, no solved mark.
    expect((await ada.json('/api/v1/me')).body.stats).toMatchObject({ xp: 0, solved: 0 });
    expect((await h.db.prepare('SELECT COUNT(*) AS n FROM submissions').first<{ n: number }>())!.n).toBe(0);

    const detail = (await ada.json('/api/v1/contests/round-1')).body;
    expect(detail.mine.find((m: { slug: string }) => m.slug === 'missing-gateway')).toMatchObject({ best: 1, submits: 2, attemptId: a.id });

    h.clock.now = liveEndOf(SPEC);
    expect((await submit(ada, a.id, solved('missing-gateway', a.seed))).body.error).toBe('window_closed');
    expect((await ada.json(`/api/v1/contest-attempts/${a.id}/network`, { method: 'PUT', json: { network: '{}' } })).body.error).toBe('window_closed');
  });

  it("cannot submit on someone else's attempt; a retried submit is answered from the record", async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const a = (await openProblem(ada, 'missing-gateway')).body.attempt;
    const bo = await user(h, 'bo');
    expect((await submit(bo, a.id, solved('missing-gateway', null))).status).toBe(404);
    const id = crypto.randomUUID();
    const first = await ada.json(`/api/v1/contest-attempts/${a.id}/submissions`, { json: { submissionId: id, network: solved('missing-gateway', null) } });
    const again = await ada.json(`/api/v1/contest-attempts/${a.id}/submissions`, { json: { submissionId: id, network: unsolved('missing-gateway', null) } });
    expect(again.body).toMatchObject({ repeated: true, report: first.body.report });
  });

  it('locks practice hints, the solution and the tutor for contest problems while the window is open', async () => {
    const h = atStart();
    h.env.AI = { run: async () => ({ response: 'ok' }) };
    const ada = await user(h, 'ada');
    const practice = (await ada.json('/api/v1/problems/static-routes/attempts', { method: 'POST', json: {} })).body.attempt;
    await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const req = problemBySlug('static-routes')!.requirements[0].id;
    expect((await ada.json(`/api/v1/attempts/${practice.id}/hints`, { json: { requirement: req } })).body.error).toBe('in_contest');
    expect((await ada.json(`/api/v1/attempts/${practice.id}/solution`, { method: 'POST', json: {} })).body.error).toBe('in_contest');
    expect((await ada.json(`/api/v1/attempts/${practice.id}/tutor`, { json: { question: 'help me', network: unsolved('static-routes', null) } })).body.error).toBe('in_contest');
    // A problem outside the contest is not locked.
    const other = (await ada.json('/api/v1/problems/first-ping/attempts', { method: 'POST', json: {} })).body.attempt;
    expect((await ada.json(`/api/v1/attempts/${other.id}/hints`, { json: { requirement: problemBySlug('first-ping')!.requirements[0].id } })).status).toBe(200);
    // After the window, the lock lifts.
    h.clock.now = liveEndOf(SPEC);
    expect((await ada.json(`/api/v1/attempts/${practice.id}/hints`, { json: { requirement: req } })).status).toBe(200);
  });
});

describe('contests: board', () => {
  it('ranks by points then penalty, marks virtual entrants and hides hidden profiles', async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    const bo = await user(h, 'bo');
    for (const b of [ada, bo]) await b.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const aa = (await openProblem(ada, 'missing-gateway')).body.attempt;
    const ba = (await openProblem(bo, 'missing-gateway')).body.attempt;
    h.clock.now += 10 * MIN;
    await submit(ada, aa.id, solved('missing-gateway', null));
    h.clock.now += 10 * MIN;
    await submit(bo, ba.id, solved('missing-gateway', null));
    await h.db.prepare("UPDATE users SET profile_visibility = 'hidden' WHERE handle = 'bo'").run();

    h.clock.now = liveEndOf(SPEC) + MIN;
    const vi = await user(h, 'vi');
    await vi.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });

    const r = await h.browser().json('/api/v1/contests/round-1/board');
    expect(r.res.headers.get('Cache-Control')).toBe('public, max-age=30');
    const rows = r.body.rows;
    expect(rows.map((x: { displayName: string; rank: number; points: number; penalty: number; virtual: boolean }) => [x.displayName, x.rank, x.points, x.penalty, x.virtual])).toEqual([
      ['ada', 1, 100, 10, false],
      ['Hidden learner', 2, 100, 20, false],
      ['vi', 3, 0, 0, true],
    ]);
    expect(rows[1].handle).toBeNull();
    // Both typed the same reference fix: flagged for review, not punished.
    expect(rows[0].sameNetworkAsAnother).toBe(true);
    expect(rows[2].sameNetworkAsAnother).toBe(false);
  });

  it('contest data is in the export and goes with the account', async () => {
    const h = atStart();
    const ada = await user(h, 'ada');
    await ada.json('/api/v1/contests/round-1/start', { method: 'POST', json: {} });
    const a = (await openProblem(ada, 'missing-gateway')).body.attempt;
    await submit(ada, a.id, solved('missing-gateway', null));
    const ex = (await ada.json('/api/v1/me/export')).body;
    expect(ex.contest_entries).toHaveLength(1);
    expect(ex.contest_attempts).toHaveLength(1);
    expect(ex.contest_submissions).toHaveLength(1);
    await ada.json('/api/v1/me/delete', { json: { confirm: 'ada' } });
    for (const t of ['contest_entries', 'contest_attempts', 'contest_submissions']) expect((await h.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n, t).toBe(0);
  });
});
