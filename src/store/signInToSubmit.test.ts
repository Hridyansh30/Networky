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

describe('signing in to submit keeps the network built as a guest', () => {
  const attempt = (slug: string, network: string | null, seed: number | null = null) => ({ id: 'a'.repeat(32), slug, specVersion: 1, seed, network, hints: {}, hintTexts: {}, answers: {}, progress: null });
  let saved: { path: string; body: string }[] = [];
  function signedInServer(network: string | null, seed: number | null = null) {
    saved = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
      const slug = path.split('/')[2];
      if (init?.method === 'PUT') saved.push({ path, body: String(init.body) });
      if (init?.method === 'PUT') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(json({ attempt: { ...attempt(slug, network, seed), specVersion: s().variant?.version ?? 1 } }));
    });
  }

  async function buildAsGuest(slug: string) {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('no server')));
    await s().open(slug);
    const { useTopologyStore } = await import('./topologyStore');
    useTopologyStore.getState().apply(({ topology, layout }) => ({ topology: { ...topology, devices: { ...topology.devices } }, layout: { ...layout, PC1: { x: 999, y: 999 } } }));
    await s().flush();
    s().close();
    return useTopologyStore;
  }

  it('a fresh account attempt starts from the guest network, saved to the account', async () => {
    const topo = await buildAsGuest('first-ping');
    await s().useServer({});
    signedInServer(null);
    await s().open('first-ping');
    expect(topo.getState().layout.PC1).toEqual({ x: 999, y: 999 });
    await new Promise((r) => setTimeout(r, 0));
    expect(saved).toHaveLength(1);
    expect(saved[0].path).toBe(`/attempts/${'a'.repeat(32)}/network`);
  });

  it('a network already on the account wins over the guest one', async () => {
    const topo = await buildAsGuest('first-ping');
    const { serialize } = await import('../model/serialize');
    const accountNet = serialize({ topology: topo.getState().topology, layout: { ...topo.getState().layout, PC1: { x: 5, y: 5 } } });
    await s().useServer({});
    signedInServer(accountNet);
    await s().open('first-ping');
    expect(topo.getState().layout.PC1).toEqual({ x: 5, y: 5 });
    expect(saved).toHaveLength(0);
  });

  it('a randomized problem starts fresh: the account draws its own numbers', async () => {
    const topo = await buildAsGuest('join-the-lan');
    await s().useServer({});
    signedInServer(null, 12345);
    await s().open('join-the-lan');
    expect(topo.getState().layout.PC1).not.toEqual({ x: 999, y: 999 });
    expect(saved).toHaveLength(0);
  });
});
