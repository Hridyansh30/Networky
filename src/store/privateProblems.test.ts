// Private problems from the browser's side, against the real API (the server
// test harness, with the template pack standing in for the private repo):
// the store lists them, opens their public half, Runs in the browser, and
// leaves Submit, hints and the solution to the server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleGateway } from '../../content-template/problems/sample';
import { harness, type Browser } from '../../server/__tests__/harness';
import { instantiate } from '../problems/params';
import { MemoryProgress } from '../storage/progressRepository';
import { resetAccountStore, useAccountStore } from './accountStore';
import { allProblems, ensureProblem, findProblem, usePrivateProblems } from './privateProblems';
import { resetProblemStore, useProblemStore } from './problemStore';
import { useProjectStore } from './projectStore';
import { useTopologyStore } from './topologyStore';

vi.mock('../../server/privateContent', async () => await import('../../content-template/server'));

const SLUG = sampleGateway.slug;
const s = () => useProblemStore.getState();
let b: Browser;
let calls: string[];

beforeEach(() => {
  resetAccountStore();
  resetProblemStore(new MemoryProgress());
  useProjectStore.getState().newProject();
  b = harness().browser();
  calls = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://x');
    calls.push(`${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`);
    return b.req(url.pathname + url.search, { method: init?.method, body: init?.body, headers: init?.headers });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetAccountStore();
});

/** The reference solution for whatever variant is open. */
function solveOnCanvas() {
  const v = instantiate(sampleGateway, s().variant!.seed);
  useTopologyStore.getState().replaceAll({ topology: v.reference(v.values), layout: {} });
}

describe('private problems in the app', () => {
  it('are listed after the open ones once the server says accounts exist', async () => {
    await useAccountStore.getState().load();
    await usePrivateProblems.getState().setAvailable(true); // the list already asked for
    expect(usePrivateProblems.getState().status).toBe('ready');
    const all = allProblems();
    expect(all.at(-1)).toMatchObject({ slug: SLUG, isPrivate: true, randomized: true });
    expect(all).toHaveLength(37);
  });

  it('a guest can open and Run one, but hints and Submit ask to sign in', async () => {
    await useAccountStore.getState().load();
    expect(await s().open(SLUG)).toBe(true);
    const v = s().variant!;
    expect(v.publicHalf?.seed).toBe(1);
    expect(v.requirements.flatMap((r) => r.hints).every((h) => h === '')).toBe(true);
    solveOnCanvas();
    await s().run();
    expect(s().report?.tests.map((t) => [t.id, t.pass])).toEqual([['pc1-to-pc2', true]]);
    await s().unlockHint('gateway');
    expect(s().signInNeeded).toBe(true);
    useProblemStore.setState({ signInNeeded: false });
    await s().submit();
    expect(s().signInNeeded).toBe(true);
    expect(s().report?.scope).toBe('run');
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual([]);
  });

  it('signed in: the attempt brings its own variant, the server grades and sends hints and the solution', async () => {
    await b.signIn('kavya');
    await useAccountStore.getState().load();
    expect(useAccountStore.getState().status).toBe('signed-in');
    expect(await s().open(SLUG)).toBe(true);
    const seed = s().variant!.seed!;
    expect(s().variant!.publicHalf?.seed).toBe(seed);
    expect(s().variant!.statement).toBe(instantiate(sampleGateway, seed).statement);

    await s().unlockHint('gateway');
    expect(s().variant!.requirements[0].hints[0]).toBe(instantiate(sampleGateway, seed).requirements[0].hints[0]);
    expect(s().variant!.requirements[0].hints[1]).toBe('');

    solveOnCanvas();
    await s().submit();
    expect(s().report?.scope).toBe('submit');
    expect(s().report?.tests.map((t) => t.id)).toEqual(['pc1-to-pc2', 'hidden-1', 'hidden-2']);
    expect(s().progress[SLUG]).toMatchObject({ solved: true });

    expect(s().variant!.solution).toBeUndefined();
    await s().openSolution();
    expect(s().variant!.solution).toBe(instantiate(sampleGateway, seed).solution);
  });

  it('do not exist where there are no accounts', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('no server')));
    await useAccountStore.getState().load();
    expect(usePrivateProblems.getState().status).toBe('off');
    expect(await ensureProblem(SLUG)).toBeUndefined();
    expect(findProblem(SLUG)).toBeUndefined();
    expect(await s().open(SLUG)).toBe(false);
  });

  it('refuses a public half that claims an open slug', () => {
    expect(() => usePrivateProblems.getState().register({})).toThrow();
  });
});
