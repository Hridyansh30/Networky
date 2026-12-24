import { describe, expect, it } from 'vitest';
import { problemBySlug } from '../problems/catalog';
import { board, CONTESTS, inWindow, liveEndOf, phaseOf, startDecision, startOf, validateContest, windowEnd, type ContestSpec, type ContestSubmit, type Entry } from '.';

const MIN = 60_000;
const c: ContestSpec = { slug: 'test-round', title: 'T', description: 'd', startsAt: '2027-01-09T14:00:00Z', durationMinutes: 60, problems: ['a', 'b', 'c'] };
const T0 = Date.parse(c.startsAt);
const diff = { a: 'easy', b: 'medium', c: 'hard' } as const;

describe('contest catalog', () => {
  it('every contest is valid', () => {
    for (const k of CONTESTS) expect(validateContest(k, (s) => problemBySlug(s)?.type)).toEqual([]);
    expect(new Set(CONTESTS.map((k) => k.slug)).size).toBe(CONTESTS.length);
  });

  it('rejects bad contests', () => {
    const types = (s: string) => ({ a: 'configure', b: 'troubleshoot', c: 'configure', p: 'predict' })[s];
    expect(validateContest(c, types)).toEqual([]);
    expect(validateContest({ ...c, problems: ['a', 'b', 'p'] }, types).join()).toMatch(/predict/);
    expect(validateContest({ ...c, problems: ['a', 'b', 'zz'] }, types).join()).toMatch(/no problem zz/);
    expect(validateContest({ ...c, problems: ['a', 'a', 'b'] }, types).join()).toMatch(/twice/);
    expect(validateContest({ ...c, problems: ['a', 'b'] }, types).join()).toMatch(/3 to 5/);
    expect(validateContest({ ...c, durationMinutes: 10 }, types).join()).toMatch(/duration/);
    expect(validateContest({ ...c, startsAt: '2027-01-09 14:00' }, types).join()).toMatch(/UTC/);
  });
});

describe('contest clock', () => {
  it('phases', () => {
    expect(phaseOf(c, T0 - 1)).toBe('upcoming');
    expect(phaseOf(c, T0)).toBe('live');
    expect(phaseOf(c, liveEndOf(c) - 1)).toBe('live');
    expect(phaseOf(c, liveEndOf(c))).toBe('ended');
  });

  it('a live entrant who joins late still ends with the contest; a virtual one gets the full duration', () => {
    expect(windowEnd(c, { startedAt: T0 + 20 * MIN, virtual: false })).toBe(T0 + 60 * MIN);
    const late = T0 + 3 * 86_400_000;
    expect(windowEnd(c, { startedAt: late, virtual: true })).toBe(late + 60 * MIN);
    expect(inWindow(c, { startedAt: late, virtual: true }, late + 59 * MIN)).toBe(true);
    expect(inWindow(c, { startedAt: late, virtual: true }, late + 60 * MIN)).toBe(false);
    expect(inWindow(c, { startedAt: late, virtual: true }, late - 1)).toBe(false);
  });

  it('starting: not before the start, once only, virtual after the end', () => {
    expect(startDecision(c, T0 - 1, false)).toEqual({ ok: false, reason: 'upcoming' });
    expect(startDecision(c, T0 + MIN, false)).toEqual({ ok: true, virtual: false });
    expect(startDecision(c, liveEndOf(c), false)).toEqual({ ok: true, virtual: true });
    expect(startDecision(c, T0 + MIN, true)).toEqual({ ok: false, reason: 'entered' });
    expect(startOf(c)).toBe(T0);
  });
});

describe('contest board', () => {
  const e = (userId: string, startedAt = T0, virtual = false): Entry => ({ userId, startedAt, virtual });
  const s = (userId: string, slug: string, fraction: number, minute: number, from = T0): ContestSubmit => ({ userId, slug, fraction, at: from + minute * MIN });

  it('points: difficulty x best fraction; penalty: minutes to the best submit + 5 per submit before it', () => {
    const [row] = board(c, diff, [e('ada')], [s('ada', 'a', 0.5, 3), s('ada', 'a', 1, 10), s('ada', 'b', 0.5, 20), s('ada', 'b', 0.25, 25)]);
    expect(row.points).toBe(100 + 100);
    expect(row.problems[0]).toMatchObject({ best: 1, points: 100, failedBefore: 1, minutes: 10, submits: 2 });
    // A worse later submit changes nothing.
    expect(row.problems[1]).toMatchObject({ best: 0.5, points: 100, failedBefore: 0, minutes: 20, submits: 2 });
    expect(row.problems[2]).toMatchObject({ best: 0, points: 0, minutes: null });
    expect(row.penalty).toBe(10 + 5 + 20);
  });

  it('ranks by points, then penalty; equal both share a rank', () => {
    const rows = board(
      c,
      diff,
      [e('ada'), e('bo'), e('cy'), e('di')],
      [s('ada', 'c', 1, 30), s('bo', 'c', 1, 20), s('cy', 'c', 1, 20), s('di', 'a', 1, 1)],
    );
    expect(rows.map((r) => [r.userId, r.rank])).toEqual([
      ['bo', 1],
      ['cy', 1],
      ['ada', 3],
      ['di', 4],
    ]);
  });

  it('ignores submits outside the entrant\'s window and times virtual entrants from their own start', () => {
    const later = T0 + 7 * 86_400_000;
    const rows = board(c, diff, [e('ada'), e('vi', later, true)], [s('ada', 'a', 1, 61), s('vi', 'a', 1, 5, later), s('vi', 'b', 1, 70, later)]);
    const ada = rows.find((r) => r.userId === 'ada')!;
    const vi = rows.find((r) => r.userId === 'vi')!;
    expect(ada.points).toBe(0);
    expect(vi).toMatchObject({ points: 100, penalty: 5, virtual: true, rank: 1 });
  });

  it('an entrant with no submits is on the board with zero', () => {
    expect(board(c, diff, [e('ada')], [])).toEqual([expect.objectContaining({ userId: 'ada', points: 0, penalty: 0, rank: 1 })]);
  });
});
