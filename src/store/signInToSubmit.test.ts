import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryProgress } from '../storage/progressRepository';
import { resetAccountStore } from './accountStore';
import { resetProblemStore, useProblemStore } from './problemStore';
import { useProjectStore } from './projectStore';

const s = () => useProblemStore.getState();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

/** A server that says who is signed in (nobody) and how sign-in works. */
function server(signIn: { github: boolean; dev: boolean }) {
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
    if (path === '/meta') return Promise.resolve(json({ engineVersion: 'any', problemCount: 36, ready: true, signIn }));
    if (path === '/me') return Promise.resolve(json({ user: null }));
    return Promise.reject(new Error(`unexpected ${path}`));
  });
}

let repo: MemoryProgress;
beforeEach(() => {
  resetAccountStore();
  repo = new MemoryProgress();
  resetProblemStore(repo);
  useProjectStore.getState().newProject();
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetAccountStore();
});

describe('Submit needs an account (like LeetCode)', () => {
  it('a guest can Run, but Submit asks to sign in and records nothing', async () => {
    server({ github: true, dev: false });
    await s().open('first-ping');
    await s().run();
    expect(s().report?.scope).toBe('run');
    await s().submit();
    expect(s().signInNeeded).toBe(true);
    expect(s().report?.scope).toBe('run'); // no submit report
    expect((await repo.get('first-ping'))?.submits).toBe(0);
  });

  it('a guest cannot lock in a predict answer either', async () => {
    server({ github: true, dev: false });
    await s().open('predict-ping-vs-port');
    const q = s().variant!.questions![0];
    await s().answer(q.id, q.choices[0]);
    expect(s().signInNeeded).toBe(true);
    expect((await repo.get('predict-ping-vs-port'))?.answers?.[q.id]).toBeUndefined();
  });

  it('with no server, Submit grades in this browser as before', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('no server')));
    await s().open('first-ping');
    await s().submit();
    expect(s().signInNeeded).toBe(false);
    expect(s().report?.scope).toBe('submit');
    expect((await repo.get('first-ping'))?.submits).toBe(1);
  });

  it('with a server that has no sign-in set up, Submit still grades here', async () => {
    server({ github: false, dev: false });
    await s().open('first-ping');
    await s().submit();
    expect(s().signInNeeded).toBe(false);
    expect(s().report?.scope).toBe('submit');
  });
});
