// Unit practice and unit tests on the API, with the template pack's sample
// MCQs standing in for the private banks. What must hold:
//   - questions reach the browser without answers or explanations;
//   - practice checks each answer at once, and the first answer stands;
//   - a test checks nothing until finish, refuses answers after time is up,
//     and still grades what was saved in time;
//   - a set is somebody's: another user cannot read or answer it.
import { describe, expect, it, vi } from 'vitest';
import { SAMPLE_MCQS } from '../../content-template/quiz/sample';
import { questionOf, QUIZ_SETUP, type PlanEntry } from '../../src/quiz';
import { QUIZ_LIMITS } from '../routes/quiz';
import { harness, type Browser, type Harness } from './harness';

vi.mock('../privateContent', async () => await import('../../content-template/server'));

const BANK = new Map(SAMPLE_MCQS.map((i) => [i.id, i]));

async function start(b: Browser, unit: number, mode: 'practice' | 'test') {
  const r = await b.json(`/api/v1/units/${unit}/sets`, { json: { mode } });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.set;
}

/** The right answers, read from the stored plan (what only the server knows). */
async function key(h: Harness, id: string): Promise<Record<string, string>[]> {
  const row = await h.db.prepare('SELECT plan FROM quiz_sets WHERE id = ?').bind(id).first<{ plan: string }>();
  return (JSON.parse(row!.plan) as PlanEntry[]).map((e) => ({ ...questionOf(e, BANK)!.expected }));
}

const wrong = (right: Record<string, string>, shownChoices: string[] | undefined) =>
  shownChoices ? { choice: shownChoices.find((c) => c !== right.choice)! } : Object.fromEntries(Object.keys(right).map((k) => [k, '1']));

describe('unit practice and tests', () => {
  it('lists the units for anyone, with how many MCQs each has', async () => {
    const h = harness();
    const r = await h.browser().json('/api/v1/units');
    expect(r.status).toBe(200);
    expect(r.res.headers.get('Cache-Control')).toContain('public');
    expect(r.body.units).toHaveLength(6);
    expect(r.body.units[0]).toMatchObject({ id: 1, mcqs: 2, numericals: ['delay', 'throughput'] });
    expect(r.body.units[2]).toMatchObject({ id: 3, mcqs: 0 });
    expect(r.body.test.minutes).toBe(QUIZ_SETUP.test.minutes);
    expect(JSON.stringify(r.body)).not.toContain(SAMPLE_MCQS[0].explanation);
  });

  it('needs a signed-in user, and a unit with questions', async () => {
    const h = harness();
    const guest = h.browser();
    expect((await guest.json('/api/v1/units/1/sets', { json: { mode: 'practice' } })).status).toBe(401);
    const b = h.browser();
    await b.signIn('ada');
    expect((await b.json('/api/v1/units/9/sets', { json: { mode: 'practice' } })).status).toBe(404);
    // Unit 2 has one MCQ and no numericals: a short set. A unit with nothing at all cannot start.
    expect((await start(b, 2, 'practice')).total).toBe(1);
  });

  it('sends questions without their answers', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const set = await start(b, 1, 'practice');
    expect(set.total).toBe(2 + QUIZ_SETUP.practice.numericals);
    const text = JSON.stringify(set);
    for (const item of SAMPLE_MCQS) expect(text).not.toContain(item.explanation);
    expect(text).not.toContain('"expected"');
    expect(text).not.toContain('"explanation"');
    expect(set.questions.slice(0, 2).every((q: { source: string }) => q.source === 'mcq')).toBe(true);
    expect(set.questions.slice(2).map((q: { source: string }) => q.source).every((s: string) => ['delay', 'throughput'].includes(s))).toBe(true);
  });

  it('practice: checks and explains each answer at once, and the first answer stands', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const set = await start(b, 1, 'practice');
    const answers = await key(h, set.id);
    const first = await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: wrong(answers[0], set.questions[0].choices) } });
    expect(first.body.result.correct).toBe(false);
    expect(first.body.result.expected).toEqual(answers[0]);
    expect(first.body.result.explanation[0].length).toBeGreaterThan(10);
    // Now that it knows the answer, a second try changes nothing.
    const retry = await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: answers[0] } });
    expect(retry.body.result.correct).toBe(false);
    for (let i = 1; i < set.total; i++) expect((await b.json(`/api/v1/quiz-sets/${set.id}/answers/${i}`, { json: { answer: answers[i] } })).body.result.correct).toBe(true);
    const done = await b.json(`/api/v1/quiz-sets/${set.id}/finish`, { json: {} });
    expect(done.body.set).toMatchObject({ finished: true, correct: set.total - 1 });
    expect((await b.json(`/api/v1/quiz-sets/${set.id}/answers/1`, { json: { answer: answers[1] } })).status).toBe(409);
  });

  it('a test never shows a practice MCQ, and practice never shows a test MCQ', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const promptsOf = (pool: 'practice' | 'test') => SAMPLE_MCQS.filter((i) => i.unit === 1 && (i.pool ?? 'practice') === pool).map((i) => i.prompt);
    const p = await start(b, 1, 'practice');
    const t = await start(b, 1, 'test');
    const shownPrompts = (s: { questions: { source: string; prompt: string }[] }) => s.questions.filter((q) => q.source === 'mcq').map((q) => q.prompt);
    expect(shownPrompts(p).sort()).toEqual(promptsOf('practice').sort());
    expect(shownPrompts(t).sort()).toEqual(promptsOf('test').sort());
    const units = (await b.json('/api/v1/units')).body.units;
    expect(units[0]).toMatchObject({ mcqs: promptsOf('practice').length, testMcqs: promptsOf('test').length });
  });

  it('test: saves answers without verdicts, allows changes until time is up, then grades what was saved', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const set = await start(b, 1, 'test');
    expect(set.deadline - set.createdAt).toBe(QUIZ_SETUP.test.minutes * 60_000);
    const answers = await key(h, set.id);
    const saved = await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: wrong(answers[0], set.questions[0].choices) } });
    expect(saved.body.result).toBeNull();
    await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: answers[0] } }); // changed my mind: allowed
    await b.json(`/api/v1/quiz-sets/${set.id}/answers/1`, { json: { answer: answers[1] } });
    const resumed = (await b.json(`/api/v1/quiz-sets/${set.id}`)).body.set;
    expect(resumed.results.every((r: unknown) => r === null)).toBe(true);
    expect(JSON.stringify(resumed)).not.toContain('"explanation"');

    h.clock.now += QUIZ_SETUP.test.minutes * 60_000 + QUIZ_LIMITS.graceMs + 1;
    const late = await b.json(`/api/v1/quiz-sets/${set.id}/answers/2`, { json: { answer: answers[2] } });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe('time_up');
    const done = (await b.json(`/api/v1/quiz-sets/${set.id}/finish`, { json: {} })).body.set;
    expect(done.correct).toBe(2); // the two saved in time; the rest were never answered
    expect(done).toMatchObject({ counted: true, xp: 2 * QUIZ_SETUP.test.xpPerCorrect });
    expect(done.results.filter((r: { correct: boolean }) => r.correct)).toHaveLength(2);
    expect(done.results[0].explanation.length).toBe(1);
    // Finishing twice keeps the first result.
    expect((await b.json(`/api/v1/quiz-sets/${set.id}/finish`, { json: {} })).body.set.correct).toBe(2);
  });

  it("keeps sets private: another user can neither read nor answer one", async () => {
    const h = harness();
    const ada = h.browser();
    await ada.signIn('ada');
    const set = await start(ada, 1, 'practice');
    const bob = h.browser();
    await bob.signIn('bob');
    expect((await bob.json(`/api/v1/quiz-sets/${set.id}`)).status).toBe(404);
    expect((await bob.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: { choice: 'x' } } })).status).toBe(404);
    expect((await bob.json(`/api/v1/quiz-sets/${set.id}/finish`, { json: {} })).status).toBe(404);
  });

  it('refuses malformed answers and indexes outside the set', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const set = await start(b, 1, 'practice');
    expect((await b.json(`/api/v1/quiz-sets/${set.id}/answers/99`, { json: { answer: { choice: 'x' } } })).status).toBe(404);
    expect((await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: { choice: 'x'.repeat(201) } } })).status).toBe(400);
    expect((await b.json(`/api/v1/quiz-sets/${set.id}/answers/0`, { json: { answer: { '../x': 'y' } } })).status).toBe(400);
  });

  it('caps sets per UTC day', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    for (let i = 0; i < QUIZ_LIMITS.setsPerDay; i++) await start(b, 2, 'practice');
    expect((await b.json('/api/v1/units/2/sets', { json: { mode: 'practice' } })).status).toBe(429);
  });

  it('shows progress per unit: practice accuracy, recent and best tests, and open sets', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const p = await start(b, 2, 'practice');
    const [a] = await key(h, p.id);
    await b.json(`/api/v1/quiz-sets/${p.id}/answers/0`, { json: { answer: a } });
    await b.json(`/api/v1/quiz-sets/${p.id}/finish`, { json: {} });
    const t = await start(b, 2, 'test');
    const r = (await b.json('/api/v1/me/units')).body.units[1];
    expect(r.practice).toEqual({ sets: 1, answered: 1, correct: 1 });
    expect(r.open).toEqual([{ id: t.id, mode: 'test', deadline: t.deadline }]);
    await b.json(`/api/v1/quiz-sets/${t.id}/finish`, { json: {} });
    const after = (await b.json('/api/v1/me/units')).body.units[1];
    expect(after.record).toMatchObject({ correct: 0, total: 1, xp: 0 });
    expect(after.tests).toHaveLength(1);
  });

  it('the first test counts: its score is the record and earns XP once; retakes change neither', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const first = await start(b, 2, 'test');
    expect(first.counted).toBe(true);
    const [a] = await key(h, first.id);
    await b.json(`/api/v1/quiz-sets/${first.id}/answers/0`, { json: { answer: wrong(a, first.questions[0].choices) } });
    const scored = (await b.json(`/api/v1/quiz-sets/${first.id}/finish`, { json: {} })).body.set;
    expect(scored).toMatchObject({ counted: true, correct: 0, xp: 0 });
    // A retake, all right this time: scored and explained, but it is not the record and pays nothing.
    h.clock.now += 60_000;
    const retake = await start(b, 2, 'test');
    expect(retake.counted).toBe(false);
    const [r] = await key(h, retake.id);
    await b.json(`/api/v1/quiz-sets/${retake.id}/answers/0`, { json: { answer: r } });
    const again = (await b.json(`/api/v1/quiz-sets/${retake.id}/finish`, { json: {} })).body.set;
    expect(again).toMatchObject({ counted: false, correct: 1, xp: null });
    const unit = (await b.json('/api/v1/me/units')).body.units[1];
    expect(unit.record).toMatchObject({ correct: 0, total: 1, xp: 0 });
    expect(unit.tests.map((t: { counted: boolean }) => t.counted)).toEqual([false, true]);
    expect((await h.db.prepare("SELECT COUNT(*) AS n FROM xp_events WHERE slug LIKE 'quiz:%'").first<{ n: number }>())!.n).toBe(0);
  });

  it('pays a counted test once, as practice XP, and shows it on the owner\'s profile', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const t = await start(b, 1, 'test');
    const answers = await key(h, t.id);
    for (let i = 0; i < t.total; i++) await b.json(`/api/v1/quiz-sets/${t.id}/answers/${i}`, { json: { answer: answers[i] } });
    await b.json(`/api/v1/quiz-sets/${t.id}/finish`, { json: {} });
    await b.json(`/api/v1/quiz-sets/${t.id}/finish`, { json: {} }); // a retried finish pays nothing more
    const xp = await h.db.prepare("SELECT COUNT(*) AS n, SUM(delta) AS xp, MIN(source) AS source FROM xp_events WHERE slug LIKE 'quiz:%'").first<{ n: number; xp: number; source: string }>();
    expect(xp).toEqual({ n: 1, xp: t.total * QUIZ_SETUP.test.xpPerCorrect, source: 'drill' });
    const profile = (await b.json('/api/v1/me/profile')).body;
    expect(JSON.stringify(profile)).toContain('"unitTests"');
    const p = profile.private ?? profile.profile?.private ?? profile;
    expect(JSON.stringify(p)).toContain(`"correct":${t.total}`);
  });

  it('a first test walked away from still counts, with what was saved, once its time is up', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    const t = await start(b, 2, 'test');
    const [a] = await key(h, t.id);
    await b.json(`/api/v1/quiz-sets/${t.id}/answers/0`, { json: { answer: a } });
    // Starting a second test while the first runs is refused: no peeking at two question sets.
    expect((await b.json('/api/v1/units/2/sets', { json: { mode: 'test' } })).body.error).toBe('test_running');
    h.clock.now += QUIZ_SETUP.test.minutes * 60_000 + QUIZ_LIMITS.graceMs + 1;
    const unit = (await b.json('/api/v1/me/units')).body.units[1];
    expect(unit.record).toMatchObject({ correct: 1, total: 1, xp: QUIZ_SETUP.test.xpPerCorrect });
    // And now a retake may start; it does not count.
    expect((await start(b, 2, 'test')).counted).toBe(false);
  });

  it('exports and deletes quiz sets with the account', async () => {
    const h = harness();
    const b = h.browser();
    await b.signIn('ada');
    await start(b, 1, 'practice');
    expect((await b.json('/api/v1/me/export')).body.quiz_sets).toHaveLength(1);
    expect((await b.json('/api/v1/me/delete', { json: { confirm: 'ada' } })).status).toBe(200);
    expect((await h.db.prepare('SELECT COUNT(*) AS n FROM quiz_sets').first<{ n: number }>())!.n).toBe(0);
  });
});
