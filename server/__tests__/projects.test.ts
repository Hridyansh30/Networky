import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../src/model/examples';
import { serialize } from '../../src/model/serialize';
import { PROJECT_LIMITS } from '../routes/projects';
import { harness } from './harness';

const files = [serialize(EXAMPLES[0].build()), serialize(EXAMPLES[1].build())];
const network = (i = 0) => files[i % files.length];

describe('projects on the account', () => {
  it('needs a signed-in user', async () => {
    const h = harness();
    expect((await h.browser().json('/api/v1/me/projects')).status).toBe(401);
    expect((await h.browser().json('/api/v1/me/projects', { json: { name: 'x', network: network() } })).status).toBe(401);
  });

  it('create, list, open, rename, star, update and delete', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const made = await b.json('/api/v1/me/projects', { json: { name: '  Office\u0007 LAN ', network: network() } });
    expect(made.status).toBe(201);
    const { id } = made.body.project;
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(made.body.project.name).toBe('Office LAN');
    expect(made.body.project.deviceCount).toBeGreaterThan(0);

    expect((await b.json('/api/v1/me/projects')).body.projects.map((p: { id: string }) => p.id)).toEqual([id]);
    expect((await b.json(`/api/v1/me/projects/${id}`)).body.project.network).toBe(network());

    h.clock.now += 1000;
    const put = await b.json(`/api/v1/me/projects/${id}`, { method: 'PUT', json: { name: 'Branch office', starred: true, network: network(1) } });
    expect(put.status).toBe(200);
    expect(put.body.project).toMatchObject({ name: 'Branch office', starred: true, updatedAt: h.clock.now });
    expect((await b.json(`/api/v1/me/projects/${id}`)).body.project.network).toBe(network(1));

    expect((await b.req(`/api/v1/me/projects/${id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await b.json(`/api/v1/me/projects/${id}`)).status).toBe(404);
    expect((await b.json('/api/v1/me/projects')).body.projects).toEqual([]);
  });

  it("a learner never sees, changes or deletes someone else's project", async () => {
    const h = harness();
    const ada = h.browser();
    await ada.signIn('ada');
    const bo = h.browser();
    await bo.signIn('bo');
    const { id } = (await ada.json('/api/v1/me/projects', { json: { name: 'mine', network: network() } })).body.project;
    expect((await bo.json(`/api/v1/me/projects/${id}`)).status).toBe(404);
    expect((await bo.json(`/api/v1/me/projects/${id}`, { method: 'PUT', json: { name: 'stolen' } })).status).toBe(404);
    expect((await bo.req(`/api/v1/me/projects/${id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await bo.json('/api/v1/me/projects')).body.projects).toEqual([]);
    expect((await ada.json(`/api/v1/me/projects/${id}`)).body.project.name).toBe('mine');
  });

  it('refuses a network the app could not open, and one over the size cap', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    expect((await b.json('/api/v1/me/projects', { json: { name: 'x', network: '{"nope":1}' } })).body.error).toBe('bad_network');
    const big = network().replace(/}$/, `,"padding":"${'x'.repeat(PROJECT_LIMITS.bytes)}"}`);
    const r = await b.json('/api/v1/me/projects', { json: { name: 'x', network: big } });
    expect([413]).toContain(r.status);
  });

  it(`keeps at most ${PROJECT_LIMITS.perUser} projects per learner`, async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    for (let i = 0; i < PROJECT_LIMITS.perUser; i++) expect((await b.json('/api/v1/me/projects', { json: { name: `p${i}`, network: network() } })).status).toBe(201);
    const r = await b.json('/api/v1/me/projects', { json: { name: 'one more', network: network() } });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe('too_many_projects');
  });

  it('caps saves per project per UTC day, and the cap resets at midnight UTC', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const { id } = (await b.json('/api/v1/me/projects', { json: { name: 'x', network: network() } })).body.project;
    for (let i = 0; i < PROJECT_LIMITS.savesPerDay - 1; i++) expect((await b.json(`/api/v1/me/projects/${id}`, { method: 'PUT', json: { starred: i % 2 === 0 } })).status).toBe(200);
    expect((await b.json(`/api/v1/me/projects/${id}`, { method: 'PUT', json: { name: 'y' } })).status).toBe(429);
    h.clock.now += 86_400_000;
    expect((await b.json(`/api/v1/me/projects/${id}`, { method: 'PUT', json: { name: 'y' } })).status).toBe(200);
  });

  it('is in the account export, and goes with the account', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    await b.json('/api/v1/me/projects', { json: { name: 'kept', network: network() } });
    const exp = (await b.json('/api/v1/me/export')).body;
    expect(exp.projects.map((p: { name: string }) => p.name)).toEqual(['kept']);
    expect((await b.json('/api/v1/me/delete', { json: { confirm: 'ada' } })).body).toEqual({ deleted: true });
    expect((await h.db.prepare('SELECT COUNT(*) AS n FROM projects').first<{ n: number }>())!.n).toBe(0);
  });
});
