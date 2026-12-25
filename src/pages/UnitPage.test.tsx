// @vitest-environment jsdom
// The unit page against a small stand-in for the quiz API, built from the
// same pure functions the server uses (src/quiz): a guest is asked to sign
// in; a signed-in learner practises with a verdict after each answer, and
// takes a test that is scored only at the end. The real routes are tested
// in server/__tests__/quiz.test.ts (the server harness needs Node, not jsdom).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_MCQS } from '../../content-template/quiz/sample';
import { checkQuestion, planQuiz, questionOf, shown, UNITS, type PlanEntry, type QuizMode, type UnitId } from '../quiz';
import { resetAccountStore } from '../store/accountStore';
import { resetQuizStore, useQuizStore } from '../store/quizStore';
import { UnitPage } from './UnitPage';


const BANK = new Map(SAMPLE_MCQS.map((i) => [i.id, i]));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The quiz API in miniature: one learner, sets in memory, the answer key never sent. */
function fakeServer(signedIn: boolean) {
  let firstTest: string | null = null;
  const sets = new Map<string, { unit: number; mode: QuizMode; plan: PlanEntry[]; answers: (Record<string, string> | null)[]; finished: boolean }>();
  const view = (id: string) => {
    const s = sets.get(id)!;
    const qs = s.plan.map((e) => questionOf(e, BANK)!);
    const results = s.answers.map((a, i) => (s.finished || (s.mode === 'practice' && a) ? checkQuestion(qs[i], a ?? {}) : null));
    return { id, unit: s.unit, mode: s.mode, counted: s.mode === 'test' && id === firstTest, xp: s.finished && s.mode === 'test' && id === firstTest ? 2 * results.filter((r) => r!.correct).length : null, total: s.plan.length, createdAt: 0, deadline: s.mode === 'test' ? 20 * 60_000 : null, now: 0, finished: s.finished, correct: s.finished ? results.filter((r) => r!.correct).length : null, questions: s.plan.map((e, i) => shown(e, qs[i])), answers: s.answers, results };
  };
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (path === '/meta') return Promise.resolve(json({ engineVersion: 'any', problemCount: 36, ready: true, signIn: { github: true, dev: false } }));
    if (path === '/me') return Promise.resolve(json({ user: signedIn ? { handle: 'ada', displayName: 'Ada', avatarUrl: null } : null, progress: {} }));
    if (path === '/units') return Promise.resolve(json({ units: UNITS.map((u) => ({ ...u, mcqs: SAMPLE_MCQS.filter((i) => i.unit === u.id).length, numericals: [] })), practice: { mcq: 8, numericals: 2 }, test: { mcq: 10, numericals: 3, minutes: 20, xpPerCorrect: 2 } }));
    if (path === '/me/units') return Promise.resolve(json({ units: UNITS.map((u) => ({ id: u.id, practice: { sets: 0, answered: 0, correct: 0 }, tests: [], record: null, open: [] })) }));
    let m = /^\/units\/(\d)\/sets$/.exec(path);
    if (m) {
      const id = `set${sets.size + 1}`;
      const plan = planQuiz(Number(m[1]) as UnitId, body.mode, 1234, SAMPLE_MCQS);
      sets.set(id, { unit: Number(m[1]), mode: body.mode, plan, answers: plan.map(() => null), finished: false });
      if (body.mode === 'test' && !firstTest) firstTest = id;
      return Promise.resolve(json({ set: view(id) }, 201));
    }
    m = /^\/quiz-sets\/(\w+)\/answers\/(\d+)$/.exec(path);
    if (m) {
      const s = sets.get(m[1])!;
      const i = Number(m[2]);
      if (!(s.mode === 'practice' && s.answers[i])) s.answers[i] = body.answer;
      return Promise.resolve(json({ index: i, answer: s.answers[i], result: view(m[1]).results[i] }));
    }
    m = /^\/quiz-sets\/(\w+)\/finish$/.exec(path);
    if (m) {
      sets.get(m[1])!.finished = true;
      return Promise.resolve(json({ set: view(m[1]) }));
    }
    return Promise.resolve(json({ error: 'not_found' }, 404));
  };
}

beforeEach(() => {
  resetAccountStore();
  resetQuizStore();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetAccountStore();
});

/** The right answers of the set on screen, computed the server's way. */
function answerKey(): Record<string, string>[] {
  const s = useQuizStore.getState().set!;
  const plan = planQuiz(s.unit as UnitId, s.mode, 1234, SAMPLE_MCQS);
  return plan.map((e) => ({ ...questionOf(e, BANK)!.expected }));
}

describe('Unit page', () => {
  it('asks a guest to sign in, and still lists the unit and its problems', async () => {
    vi.stubGlobal('fetch', fakeServer(false));
    render(<UnitPage unit={1} />);
    expect(await screen.findByText('Sign in to practise this unit')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Unit 1:/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Start practice/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Your first ping' })).toBeTruthy();
  });

  it('practice: a wrong answer is explained, and the set can be finished', async () => {
    vi.stubGlobal('fetch', fakeServer(true));
    render(<UnitPage unit={2} />); // one MCQ, no numericals
    fireEvent.click(await screen.findByRole('button', { name: /Start practice/ }));
    await screen.findByText('Question 1 of 1');
    const [right] = answerKey();
    const wrong = SAMPLE_MCQS.find((i) => i.unit === 2)!.choices.find((c) => c !== right.choice)!;
    fireEvent.click(screen.getByRole('button', { name: wrong }));
    expect(await screen.findByText('Not quite.')).toBeTruthy();
    expect(screen.getByText(/Ordinary DNS queries use UDP port 53/)).toBeTruthy();
    // The verdict is final: the options are locked.
    expect((screen.getByRole('button', { name: right.choice }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(await screen.findByText('0 of 1 right (0%)')).toBeTruthy();
  });

  it('test: answers are saved without verdicts and scored at the end', async () => {
    vi.stubGlobal('fetch', fakeServer(true));
    render(<UnitPage unit={1} />);
    expect(await screen.findByText(/Your first test is the one that counts/)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /Start the test/ }));
    expect(await screen.findByRole('timer')).toBeTruthy();
    const key = answerKey();
    const s = useQuizStore.getState().set!;
    expect(s.total).toBe(5); // 2 sample MCQs + 3 numericals (delay, throughput)
    fireEvent.click(screen.getAllByRole('button', { name: key[0].choice })[0]);
    await waitFor(() => expect(useQuizStore.getState().set!.answers[0]).toEqual(key[0]));
    expect(screen.queryByText('Right.')).toBeNull();
    expect(screen.getByText('1 of 5 answered · this test counts')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Submit the test' }));
    expect(await screen.findByText('1 of 5 right (20%)')).toBeTruthy();
    expect(screen.getByText(/Your first test: this is your score for the unit, \+2 XP/)).toBeTruthy();
    expect(screen.getAllByText('Right.')).toHaveLength(1);
    expect(screen.getAllByText('Not quite.')).toHaveLength(4);
  });
});
