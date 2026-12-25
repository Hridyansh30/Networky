// Unit practice and unit tests in the browser. The server holds the answer
// key (server/routes/quiz.ts): this store only shows questions, sends
// answers and shows the verdicts it gets back. Needs the server and an
// account; there is no offline mode, because there is no local answer key.

import { create } from 'zustand';
import { api, ApiError } from '../api/client';
import type { CheckResult } from '../drills';
import type { ShownQuestion, Unit } from '../quiz';

export interface UnitInfo extends Unit {
  /** Practice-only MCQs. */
  mcqs: number;
  /** Test-only MCQs: never shown in practice, so the first test is unseen. */
  testMcqs?: number;
  numericals: string[];
}

export interface UnitList {
  units: UnitInfo[];
  practice: { mcq: number; numericals: number };
  test: { mcq: number; numericals: number; minutes: number; xpPerCorrect: number };
}

export interface MyUnit {
  id: number;
  practice: { sets: number; answered: number; correct: number };
  tests: { id: string; correct: number; total: number; finishedAt: number; counted: boolean }[];
  /** The unit's first test: the record. Retakes never replace it. */
  record: { correct: number; total: number; xp: number; finishedAt: number } | null;
  open: { id: string; mode: 'practice' | 'test'; deadline: number | null }[];
}

export type QuizResult = { correct: boolean; expected: Record<string, string>; check: CheckResult; explanation: string[] } | { correct: true; withdrawn: true };

export interface QuizSetView {
  id: string;
  unit: number;
  mode: 'practice' | 'test';
  total: number;
  createdAt: number;
  deadline: number | null;
  /** The server's clock when it answered: the timer counts from this, not from this computer's clock. */
  now: number;
  finished: boolean;
  correct: number | null;
  /** The unit's first test: its score is the record and it earns XP. */
  counted: boolean;
  xp: number | null;
  questions: (ShownQuestion | { source: 'withdrawn'; type: 'choice'; prompt: string; choices: string[] })[];
  answers: (Record<string, string> | null)[];
  results: (QuizResult | null)[];
}

interface QuizState {
  units: UnitList | null;
  mine: MyUnit[] | null;
  set: QuizSetView | null;
  /** Milliseconds to add to Date.now() to get the server's clock. */
  skew: number;
  /** The question on screen (practice goes one at a time). */
  current: number;
  busy: boolean;
  error: string | null;
  loadUnits(): Promise<void>;
  loadMine(): Promise<void>;
  start(unit: number, mode: 'practice' | 'test'): Promise<void>;
  resume(id: string): Promise<void>;
  answer(index: number, answer: Record<string, string>): Promise<void>;
  go(index: number): void;
  finish(): Promise<void>;
  quit(): void;
}

const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

/** Practice resumes at the first question without a verdict. */
const firstOpen = (s: QuizSetView) => {
  const i = s.results.findIndex((r) => r === null);
  return i < 0 ? s.total - 1 : i;
};

export const useQuizStore = create<QuizState>((set, get) => ({
  units: null,
  mine: null,
  set: null,
  skew: 0,
  current: 0,
  busy: false,
  error: null,

  async loadUnits() {
    try {
      set({ units: await api<UnitList>('GET', '/units'), error: null });
    } catch (e) {
      set({ error: message(e) });
    }
  },

  async loadMine() {
    try {
      set({ mine: (await api<{ units: MyUnit[] }>('GET', '/me/units')).units });
    } catch {
      set({ mine: null }); // signed out, or no server: the page shows the units without progress
    }
  },

  async start(unit, mode) {
    set({ busy: true, error: null });
    try {
      const { set: s } = await api<{ set: QuizSetView }>('POST', `/units/${unit}/sets`, { mode });
      set({ set: s, skew: s.now - Date.now(), current: 0, busy: false });
    } catch (e) {
      set({ busy: false, error: message(e) });
      // A test of this unit is already running (another tab, or a reload): pick it up instead.
      if (e instanceof ApiError && e.code === 'test_running') {
        await get().loadMine();
        const open = get().mine?.find((m) => m.id === unit)?.open.find((o) => o.mode === 'test');
        if (open) await get().resume(open.id);
      }
    }
  },

  async resume(id) {
    set({ busy: true, error: null });
    try {
      const { set: s } = await api<{ set: QuizSetView }>('GET', `/quiz-sets/${encodeURIComponent(id)}`);
      set({ set: s, skew: s.now - Date.now(), current: s.mode === 'practice' ? firstOpen(s) : 0, busy: false });
    } catch (e) {
      set({ busy: false, error: message(e) });
    }
  },

  async answer(index, answer) {
    const s = get().set;
    if (!s || s.finished) return;
    set({ busy: true, error: null });
    try {
      const r = await api<{ index: number; answer: Record<string, string>; result: QuizResult | null }>('POST', `/quiz-sets/${s.id}/answers/${index}`, { answer });
      const now = get().set;
      if (now?.id !== s.id) return;
      const answers = [...now.answers];
      const results = [...now.results];
      answers[index] = r.answer;
      results[index] = r.result;
      set({ set: { ...now, answers, results }, busy: false });
    } catch (e) {
      set({ busy: false, error: message(e) });
      if (e instanceof ApiError && e.code === 'time_up') await get().finish();
    }
  },

  go(index) {
    const s = get().set;
    if (s && index >= 0 && index < s.total) set({ current: index });
  },

  async finish() {
    const s = get().set;
    if (!s) return;
    set({ busy: true });
    try {
      const { set: done } = await api<{ set: QuizSetView }>('POST', `/quiz-sets/${s.id}/finish`, {});
      set({ set: done, busy: false });
      void get().loadMine();
    } catch (e) {
      set({ busy: false, error: message(e) });
    }
  },

  quit() {
    set({ set: null, current: 0, error: null, busy: false });
  },
}));

/** Test only. */
export function resetQuizStore() {
  useQuizStore.setState({ units: null, mine: null, set: null, skew: 0, current: 0, busy: false, error: null });
}
