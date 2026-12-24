// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContestDetail, ContestProblem } from '../api/types';
import { resetAccountStore } from '../store/accountStore';
import { resetContestStore } from '../store/contestStore';
import { clock, ContestPage, ContestsPage } from './ContestsPage';

const T0 = Date.parse('2027-01-09T14:00:00Z');
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const meta = json({ engineVersion: 'x', problemCount: 36, ready: true, signIn: { github: true, dev: false } });
const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
};

let posted: string[] = [];
function server(routes: Record<string, () => Response>) {
  posted = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
    if (init?.method === 'POST') posted.push(path);
    const f = routes[`${init?.method ?? 'GET'} ${path}`] ?? routes[path];
    return Promise.resolve(f ? f() : new Response(JSON.stringify({ error: 'not_found', message: 'No.' }), { status: 404, headers: { 'Content-Type': 'application/json' } }));
  });
}

const contest = { slug: 'round-1', title: 'Round 1: from one LAN to many', description: 'Four problems.', startsAt: '2027-01-09T14:00:00Z', durationMinutes: 75, problemCount: 4 };
const problems: ContestProblem[] = [
  { slug: 'missing-gateway', title: 'The missing gateway', difficulty: 'easy', topic: 'IP Addressing', points: 100 },
  { slug: 'join-the-lan', title: 'Join the LAN', difficulty: 'hard', topic: 'IP Addressing', points: 300 },
];
const me = (user: unknown) => json({ user, stats: { xp: 0, solved: 0, byDifficulty: {}, level: { level: 0 } }, rank: null, importedAt: null, progress: {} });

beforeEach(() => {
  resetAccountStore();
  resetContestStore();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Contests pages', () => {
  it('formats the clock', () => {
    expect(clock(65_000)).toBe('1:05');
    expect(clock(3_909_000)).toBe('1:05:09');
    expect(clock(-5)).toBe('0:00');
  });

  it('lists contests with their phase and entrants', async () => {
    server({ '/meta': meta, '/me': me(null), '/contests': json({ serverNow: T0, contests: [{ ...contest, phase: 'live', entrants: 3, entered: false }] }) });
    render(<ContestsPage />);
    await settle();
    expect(screen.getByText('Round 1: from one LAN to many')).toBeTruthy();
    expect(screen.getByText('Live now')).toBeTruthy();
    expect(screen.getByText(/3 entrants/)).toBeTruthy();
  });

  it('says so when there is no server', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<html>', { status: 200 })));
    render(<ContestsPage />);
    await settle();
    expect(screen.getByText(/need the Networky server/)).toBeTruthy();
  });

  it('a live contest: sign-in to enter, then Start, then the problems and the board', async () => {
    const before: ContestDetail = { serverNow: T0 + 60_000, contest: { ...contest, phase: 'live', problems }, entry: null, mine: null };
    const after: ContestDetail = {
      ...before,
      entry: { startedAt: T0 + 60_000, virtual: false, endsAt: T0 + 75 * 60_000, open: true },
      mine: [{ slug: 'missing-gateway', best: 1, submits: 2, attemptId: 'a'.repeat(32) }, { slug: 'join-the-lan', best: 0, submits: 0, attemptId: null }],
    };
    let entered = false;
    server({
      '/meta': meta,
      '/me': me({ handle: 'ada', displayName: 'Ada', avatarUrl: null }),
      '/contests/round-1': () => json(entered ? after : before)(),
      'POST /contests/round-1/start': () => {
        entered = true;
        return json({ entry: after.entry }, 201)();
      },
      '/contests/round-1/board': json({
        contest: 'round-1',
        rows: [{ rank: 1, handle: 'ada', displayName: 'Ada', avatarUrl: null, virtual: false, points: 100, penalty: 12, sameNetworkAsAnother: false, problems: [{ slug: 'missing-gateway', points: 100, best: 1, minutes: 7, failedBefore: 1 }, { slug: 'join-the-lan', points: 0, best: 0, minutes: null, failedBefore: 0 }] }],
      }),
    });
    render(<ContestPage slug="round-1" />);
    await settle();
    expect(screen.queryByText('The missing gateway')).toBeNull(); // not entered yet: no problem links
    fireEvent.click(screen.getByRole('button', { name: /Start the contest/ }));
    await settle();
    expect(posted).toContain('/contests/round-1/start');
    expect(screen.getByRole('link', { name: 'The missing gateway' }).getAttribute('href')).toBe('#/contests/round-1/missing-gateway');
    expect(screen.getByText('100 / 100')).toBeTruthy();
    expect(screen.getByText(/left$/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Board' })).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
  });

  it('an upcoming contest hides its problems and shows a countdown', async () => {
    server({ '/meta': meta, '/me': me(null), '/contests/round-1': json({ serverNow: T0 - 3_600_000, contest: { ...contest, phase: 'upcoming', problems: null }, entry: null, mine: null }) });
    render(<ContestPage slug="round-1" />);
    await settle();
    expect(screen.getByText(/The problems are shown when the contest starts/)).toBeTruthy();
    expect(screen.getByText(/Starts in (1:00:00|59:5\d)/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Board' })).toBeNull();
  });
});
