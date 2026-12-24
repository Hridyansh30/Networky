import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLES } from '../model/examples';
import { AccountRepository, isAccountId, memoryMovedLog, moveBrowserProjects } from './accountProjects';
import { MemoryRepository } from './projectRepository';

const file = EXAMPLES[0].build();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const cloudId = 'c'.repeat(32);
afterEach(() => vi.unstubAllGlobals());

describe('projects when signed in: the account first, this browser as fallback', () => {
  it('saves a new project to the account', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(json(201, { project: { id: cloudId, name: 'Lab', deviceCount: 4, starred: false, updatedAt: 1 } })));
    const repo = new AccountRepository(new MemoryRepository());
    const saved = await repo.save({ name: 'Lab', file });
    expect(saved).toMatchObject({ id: cloudId, where: 'account' });
    expect(isAccountId(saved.id)).toBe(true);
  });

  it('falls back to this browser when the cloud is not there (offline, 5xx, no projects route yet)', async () => {
    for (const answer of [() => Promise.reject(new TypeError('offline')), () => Promise.resolve(json(500, { error: 'internal' })), () => Promise.resolve(json(404, { error: 'not_found' }))]) {
      vi.stubGlobal('fetch', answer);
      const browser = new MemoryRepository();
      const repo = new AccountRepository(browser);
      const saved = await repo.save({ name: 'Lab', file });
      expect(saved.where).toBe('browser');
      expect(isAccountId(saved.id)).toBe(false);
      expect((await browser.list()).map((p) => p.id)).toEqual([saved.id]);
      expect((await repo.list()).map((p) => p.where)).toEqual(['browser']);
    }
  });

  it("shows the learner's own refusals instead of hiding them in a fallback", async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(json(409, { error: 'too_many_projects', message: 'You can keep 25 projects on your account.' })));
    const browser = new MemoryRepository();
    await expect(new AccountRepository(browser).save({ name: 'Lab', file })).rejects.toThrow('25 projects');
    expect(await browser.list()).toEqual([]);
  });

  it('lists both, marked, and sends each action to where the project lives', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)}`);
      if (String(input).endsWith('/me/projects')) return Promise.resolve(json(200, { projects: [{ id: cloudId, name: 'Cloud', deviceCount: 2, starred: false, updatedAt: 5 }] }));
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const browser = new MemoryRepository();
    const local = await browser.save({ name: 'Local', file });
    const repo = new AccountRepository(browser);
    const list = await repo.list();
    expect(list.map((p) => `${p.name}:${p.where}`).sort()).toEqual(['Cloud:account', 'Local:browser']);
    await repo.delete(local.id);
    expect(await browser.get(local.id)).toBeNull();
    await repo.delete(cloudId);
    expect(calls.at(-1)).toBe(`DELETE /api/v1/me/projects/${cloudId}`);
    // A project in this browser keeps saving there, even when signed in.
    calls.length = 0;
    const again = await repo.save({ id: (await browser.save({ name: 'L2', file })).id, name: 'L2', file });
    expect(again.where).toBe('browser');
    expect(calls).toEqual([]);
  });
});

describe('after sign-in, this browser\'s projects move to the account', () => {
  const created = (n: number) => ({ id: String(n).padStart(32, '0') });
  function cloud(opts: { cap?: number; tooLarge?: string } = {}) {
    const posted: string[] = [];
    vi.stubGlobal('fetch', (_: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.name === opts.tooLarge) return Promise.resolve(json(413, { error: 'project_too_large', message: 'too large' }));
      if (posted.length >= (opts.cap ?? 25)) return Promise.resolve(json(409, { error: 'too_many_projects', message: 'full' }));
      posted.push(body.name);
      return Promise.resolve(json(201, { project: { ...created(posted.length), name: body.name, deviceCount: 1, starred: body.starred ?? false, updatedAt: 1 } }));
    });
    return posted;
  }

  it('moves every project and empties the browser', async () => {
    const posted = cloud();
    const browser = new MemoryRepository();
    const a = await browser.save({ name: 'A', file });
    await browser.save({ name: 'B', file, starred: true });
    const r = await moveBrowserProjects(browser, memoryMovedLog());
    expect(posted.sort()).toEqual(['A', 'B']);
    expect(r.left).toBe(0);
    expect(isAccountId(r.moved.get(a.id)!)).toBe(true);
    expect(await browser.list()).toEqual([]);
  });

  it('keeps what the account cannot take in the browser, and stops at the cap', async () => {
    const posted = cloud({ cap: 1, tooLarge: 'Huge' });
    const browser = new MemoryRepository();
    await browser.save({ name: 'Huge', file });
    await new Promise((r) => setTimeout(r, 2));
    await browser.save({ name: 'Old', file });
    await new Promise((r) => setTimeout(r, 2));
    await browser.save({ name: 'New', file });
    const r = await moveBrowserProjects(browser, memoryMovedLog());
    expect(posted).toEqual(['New']); // newest first
    expect(r).toMatchObject({ left: 2 });
    expect((await browser.list()).map((p) => p.name).sort()).toEqual(['Huge', 'Old']);
  });

  it('never deletes from the browser when the cloud is not there', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    const browser = new MemoryRepository();
    await browser.save({ name: 'A', file });
    const r = await moveBrowserProjects(browser, memoryMovedLog());
    expect(r).toMatchObject({ left: 1 });
    expect(await browser.list()).toHaveLength(1);
  });

  it('does not copy twice if the page closed between the copy and the delete', async () => {
    const posted = cloud();
    const browser = new MemoryRepository();
    const a = await browser.save({ name: 'A', file });
    const log = memoryMovedLog();
    log.set(a.id, 'f'.repeat(32)); // copied last time, not yet deleted
    const r = await moveBrowserProjects(browser, log);
    expect(posted).toEqual([]);
    expect(r.moved.get(a.id)).toBe('f'.repeat(32));
    expect(await browser.list()).toEqual([]);
    expect(log.get(a.id)).toBeUndefined();
  });
});
