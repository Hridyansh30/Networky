// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PROBLEMS } from '../problems/catalog';
import { emptyProgress, MemoryProgress } from '../storage/progressRepository';
import { resetProblemStore, useProblemStore } from '../store/problemStore';
import { resetPrivateProblems, usePrivateProblems } from '../store/privateProblems';
import { ProblemsPage } from './ProblemsPage';

let repo: MemoryProgress;

beforeEach(() => {
  repo = new MemoryProgress();
  resetProblemStore(repo);
  resetPrivateProblems();
  history.replaceState(null, '', '/problems');
});
afterEach(cleanup);

async function renderPage() {
  render(<ProblemsPage />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

const rows = () => screen.getAllByRole('row').slice(1); // minus the header

describe('Problems page', () => {
  it('lists every problem with the real count and nothing invented', async () => {
    await renderPage();
    expect(rows()).toHaveLength(PROBLEMS.length);
    expect(screen.getByText(`${PROBLEMS.length} problems so far. More are on the way.`)).toBeTruthy();
    // Cut until they are real (docs/deferred.md).
    for (const gone of ['Acceptance', 'Leaderboard', 'Contests', 'Interview Prep', 'Upgrade', 'Discuss', 'Compete']) expect(screen.queryByText(new RegExp(gone))).toBeNull();
  });

  it('filters by topic chip, difficulty and search', async () => {
    await renderPage();
    fireEvent.click(within(screen.getByRole('group', { name: 'Topic' })).getByRole('button', { name: 'Routing' }));
    expect(rows()).toHaveLength(PROBLEMS.filter((p) => p.topic === 'Routing').length);
    expect(rows().every((r) => r.textContent?.includes('Routing'))).toBe(true);
    fireEvent.click(within(screen.getByRole('group', { name: 'Topic' })).getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'hard' } });
    expect(rows()).toHaveLength(PROBLEMS.filter((p) => p.difficulty === 'hard').length);
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'same subnet' } });
    expect(rows().map((r) => r.textContent)).toEqual([expect.stringContaining('Same subnet, no ping')]);
    fireEvent.change(screen.getByLabelText('Search problems'), { target: { value: 'zzz' } });
    expect(screen.getByText('No problems match those filters.')).toBeTruthy();
  });

  it('shows saved progress: solved status, the ring and XP', async () => {
    await repo.put({ ...emptyProgress('first-ping', 1), solved: true, best: 1 });
    await renderPage();
    const row = rows().find((r) => r.textContent?.includes('Your first ping'))!;
    expect(within(row).getByText('Solved')).toBeTruthy();
    expect(screen.getByRole('img', { name: `1 of ${PROBLEMS.length} problems solved` })).toBeTruthy();
    expect(screen.getByText('10 XP')).toBeTruthy();
    expect(useProblemStore.getState().loaded).toBe(true);
  });

  it('Random opens an unsolved problem', async () => {
    for (const p of PROBLEMS.slice(1)) await repo.put({ ...emptyProgress(p.slug, 1), solved: true, best: 1 });
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Random/ }));
    expect(location.pathname).toBe(`/problems/${PROBLEMS[0].slug}`);
  });

  it('Ctrl+K focuses the search', async () => {
    await renderPage();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(document.activeElement).toBe(screen.getByLabelText('Search problems'));
  });
});

describe('no records before an account', () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  afterEach(async () => {
    const { vi } = await import('vitest');
    vi.unstubAllGlobals();
    (await import('../store/accountStore')).resetAccountStore();
  });

  it('a guest where accounts exist sees a sign-in card, no progress, XP or statuses', async () => {
    const { vi } = await import('vitest');
    const { resetAccountStore } = await import('../store/accountStore');
    resetAccountStore();
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
      if (path === '/meta') return Promise.resolve(json({ engineVersion: 'any', problemCount: 36, ready: true, signIn: { github: true, dev: false } }));
      if (path === '/me') return Promise.resolve(json({ user: null }));
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    // A solve this browser remembers from before: not shown to a guest.
    await repo.put({ ...emptyProgress(PROBLEMS[0].slug, PROBLEMS[0].version), solved: true, best: 1 });
    await renderPage();
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(screen.getByText('Track your progress')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Sign in/ }).length).toBeGreaterThan(0);
    expect(screen.queryByText('Your Progress')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('Solved')).toBeNull();
  });

  it('lists private problems after the open ones, numbered on, with the real total', async () => {
    const { vi } = await import('vitest');
    const { resetAccountStore } = await import('../store/accountStore');
    resetAccountStore();
    const summary = { slug: 'cn-unit4-nat', version: 1, title: 'Share one public address', topic: 'NAT & ACL', difficulty: 'hard', type: 'configure', randomized: true };
    vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
      const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
      if (path === '/meta') return Promise.resolve(json({ engineVersion: 'any', problemCount: 37, ready: true, signIn: { github: true, dev: false } }));
      if (path === '/me') return Promise.resolve(json({ user: null }));
      // A malformed row is dropped, never shown half-broken.
      if (path === '/problems/private') return Promise.resolve(json({ problems: [summary, { slug: 'Bad Slug!' }] }));
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    await renderPage();
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(usePrivateProblems.getState().summaries).toHaveLength(1);
    expect(rows()).toHaveLength(PROBLEMS.length + 1);
    const last = rows().at(-1)!;
    expect(last.textContent).toContain(`${PROBLEMS.length + 1}Share one public address`);
    expect(within(last).getByText('Randomized')).toBeTruthy();
    expect(within(last).getByRole('link', { name: 'Share one public address' }).getAttribute('href')).toBe('/problems/cn-unit4-nat');
    expect(screen.getByText(`${PROBLEMS.length + 1} problems so far. More are on the way.`)).toBeTruthy();
  });
});
