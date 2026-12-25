// Private problems end to end on the API, with the template pack standing in
// for the private content repo. What must hold:
//   - anyone can list them and read the public half, which has no secrets;
//   - an attempt brings the public half of ITS variant;
//   - Submit is graded on the server with the hidden tests, and the report
//     names a hidden test only by its opaque id;
//   - hints and the solution come from the server, after the usual rules.
import { describe, expect, it, vi } from 'vitest';
import { serialize } from '../../src/model/serialize';
import { instantiate } from '../../src/problems/params';
import { fromPublicProblem, publicProblemSchema } from '../../src/problems/publicHalf';
import { sampleGateway } from '../../content-template/problems/sample';
import { harness, type Browser } from './harness';

vi.mock('../privateContent', async () => await import('../../content-template/server'));

const SLUG = sampleGateway.slug;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

async function start(b: Browser) {
  const r = await b.json(`/api/v1/problems/${SLUG}/attempts`, { method: 'POST', json: {} });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.attempt as { id: string; seed: number; problem: unknown; hintTexts: Record<string, string[]> };
}

const net = (seed: number, pick: 'start' | 'reference' | number) => {
  const v = instantiate(sampleGateway, seed);
  return serialize({ topology: pick === 'start' ? v.start(v.values) : pick === 'reference' ? v.reference(v.values) : v.wrong[pick](v.values), layout: {} });
};

/** Every string a learner must not get before earning it. */
function secrets(seed: number): string[] {
  const v = instantiate(sampleGateway, seed);
  return [...v.requirements.flatMap((r) => r.hints), v.solution!, '"pc2-to-pc1"', '"r1-gateway"'];
}

describe('private problems', () => {
  it('lists them for anyone, cacheably, and tells the meta which pack is live', async () => {
    const h = harness();
    const b = h.browser();
    const r = await b.json('/api/v1/problems/private');
    expect(r.status).toBe(200);
    expect(r.res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(r.body.problems).toEqual([{ slug: SLUG, version: 1, title: sampleGateway.title, topic: 'Routing', difficulty: 'medium', type: 'configure', randomized: true }]);
    const meta = await b.json('/api/v1/meta');
    expect(meta.body.contentPack).toBe('networky-private-content:0.1.0');
    expect(meta.body.problemCount).toBe(37);
  });

  it('serves a public half with the shown test only and stubs for the hidden ones', async () => {
    const h = harness();
    const r = await h.browser().json(`/api/v1/problems/${SLUG}/public`);
    expect(r.status).toBe(200);
    const pub = publicProblemSchema.parse(r.body.problem);
    expect(pub.seed).toBe(1); // the preview variant
    expect(pub.tests.map((t) => [t.id, t.visibility, t.points])).toEqual([
      ['pc1-to-pc2', 'shown', 3],
      ['hidden-1', 'hidden', 2],
      ['hidden-2', 'hidden', 2],
    ]);
    const text = JSON.stringify(r.body);
    for (const s of secrets(1)) expect(text).not.toContain(s);
    expect(text).not.toContain('interfaceIp');
    // And it opens as a problem the browser can Run.
    expect(fromPublicProblem(r.body.problem).requirements.every((q) => q.hints.every((x) => x === ''))).toBe(true);
  });

  it('is a 404 for open problems and unknown slugs', async () => {
    const b = harness().browser();
    expect((await b.json('/api/v1/problems/first-ping/public')).status).toBe(404);
    expect((await b.json('/api/v1/problems/no-such-thing/public')).status).toBe(404);
  });

  it('gives each attempt the public half of its own seed', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('kavya');
    const a = await start(b);
    const pub = publicProblemSchema.parse(a.problem);
    expect(pub.seed).toBe(a.seed);
    const v = instantiate(sampleGateway, a.seed);
    expect(pub.statement).toBe(v.statement);
    for (const s of secrets(a.seed)) expect(JSON.stringify(a)).not.toContain(s);
    // The same attempt reloads with the same half.
    const again = await b.json(`/api/v1/problems/${SLUG}/attempt`);
    expect(again.body.attempt.problem).toEqual(a.problem);
  });

  it('grades Submit with the hidden tests and names them only by their opaque ids', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('kavya');
    const a = await start(b);
    // Wrong mask: passes every shown test, fails the hidden configuration test.
    const wrong = await b.json(`/api/v1/attempts/${a.id}/submissions`, { json: { submissionId: uuid(), network: net(a.seed, 1) } });
    expect(wrong.status).toBe(200);
    const tests = wrong.body.report.tests as { id: string; pass: boolean; title: string; detail: string }[];
    expect(tests.map((t) => [t.id, t.pass])).toEqual([
      ['pc1-to-pc2', true],
      ['hidden-1', true],
      ['hidden-2', false],
    ]);
    expect(tests.slice(1).every((t) => t.title === 'Hidden test' && t.detail === '')).toBe(true);
    expect(wrong.body.progress).toMatchObject({ solved: false, failedSubmits: 1 });
    const right = await b.json(`/api/v1/attempts/${a.id}/submissions`, { json: { submissionId: uuid(), network: net(a.seed, 'reference') } });
    expect(right.body.progress).toMatchObject({ solved: true, xp: 20 });
    // The stored reports are the redacted ones, too.
    const { results } = await h.db.prepare('SELECT report FROM submissions WHERE slug = ?').bind(SLUG).all<{ report: string }>();
    expect(results).toHaveLength(2);
    for (const r of results) expect(r.report).not.toContain('r1-gateway');
  });

  it('sends hint texts one at a time and the solution only once it is unlocked', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('kavya');
    const a = await start(b);
    const v = instantiate(sampleGateway, a.seed);
    const hint = await b.json(`/api/v1/attempts/${a.id}/hints`, { json: { requirement: 'gateway' } });
    expect(hint.body).toEqual({ requirement: 'gateway', level: 1, texts: [v.requirements[0].hints[0]] });
    const reload = await b.json(`/api/v1/problems/${SLUG}/attempt`);
    expect(reload.body.attempt.hintTexts).toEqual({ gateway: [v.requirements[0].hints[0]] });
    expect((await b.json(`/api/v1/attempts/${a.id}/solution`, { method: 'POST', json: {} })).status).toBe(403);
    await b.json(`/api/v1/attempts/${a.id}/submissions`, { json: { submissionId: uuid(), network: net(a.seed, 'reference') } });
    const sol = await b.json(`/api/v1/attempts/${a.id}/solution`, { method: 'POST', json: {} });
    expect(sol.status).toBe(200);
    expect(sol.body.solution).toBe(v.solution);
  });

  it('counts private solves on the public profile', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('kavya');
    const a = await start(b);
    await b.json(`/api/v1/attempts/${a.id}/submissions`, { json: { submissionId: uuid(), network: net(a.seed, 'reference') } });
    const p = await h.browser().json('/api/v1/users/kavya');
    expect(p.status).toBe(200);
    expect(p.body.profile.problemCount).toBe(37);
    expect(p.body.profile.solved.map((s: { slug: string }) => s.slug)).toEqual([SLUG]);
  });
});
