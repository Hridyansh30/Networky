// Building a set from a seed, showing it without its answers, and checking
// an answer. Pure: the server builds and checks, the browser only shows.

import { checkAnswer, drillKind, type CheckResult, type DrillQuestion } from '../drills';
import { rng, type Rng } from '../problems/random';
import type { McqItem, PlanEntry, QuizMode, UnitId } from './types';
import { unitById } from './units';

export const QUIZ_SETUP = {
  /** Untimed; each answer is checked and explained at once. */
  practice: { mcq: 8, numericals: 2, levels: [1, 2] as const },
  /** Timed; nothing is checked until the end. The first test of a unit counts: it earns xpPerCorrect for each right answer, once. */
  test: { mcq: 10, numericals: 3, levels: [2] as const, minutes: 20, xpPerCorrect: 2 },
} as const;

/** The sets an MCQ may appear in (see McqItem.pool). */
export const poolOf = (item: Pick<McqItem, 'pool'>): QuizMode => item.pool ?? 'practice';

/** MCQs of one unit that a set of this mode may draw. */
export const poolItems = (bank: readonly McqItem[], unit: UnitId, mode: QuizMode): McqItem[] => bank.filter((i) => i.unit === unit && poolOf(i) === mode);

function shuffle<T>(r: Rng, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = r.int(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Drill kinds a quiz may draw numericals from: those of the unit that run without the simulator. */
export function quizDrills(unit: UnitId): string[] {
  return (unitById(unit)?.drills ?? []).filter((k) => drillKind(k) && !drillKind(k)!.runsEngine);
}

/**
 * The questions of a set: MCQs from the unit's pool for this mode (no
 * repeats, options shuffled; a test never uses a practice MCQ), then numericals from the unit's drills, spread over the kinds.
 * A small bank gives a shorter set; it never repeats a question.
 */
export function planQuiz(unit: UnitId, mode: QuizMode, seed: number, bank: readonly McqItem[]): PlanEntry[] {
  const setup = QUIZ_SETUP[mode];
  const r = rng(seed);
  const items = shuffle(r, poolItems(bank, unit, mode)).slice(0, setup.mcq);
  const plan: PlanEntry[] = items.map((i) => ({ type: 'mcq', id: i.id, order: shuffle(r, i.choices.map((_, k) => k)) }));
  const kinds = shuffle(r, quizDrills(unit));
  for (let n = 0; n < setup.numericals && kinds.length; n++) {
    plan.push({ type: 'drill', kind: kinds[n % kinds.length], seed: r.int(0, 0xffffffff), level: r.pick(setup.levels) });
  }
  return plan;
}

/** The full question, answer included. Undefined when its MCQ or drill no longer exists. */
export function questionOf(entry: PlanEntry, bank: ReadonlyMap<string, McqItem>): DrillQuestion | undefined {
  if (entry.type === 'drill') return drillKind(entry.kind)?.generate(rng(entry.seed), entry.level);
  const item = bank.get(entry.id);
  if (!item || entry.order.length !== item.choices.length) return undefined;
  return { type: 'choice', prompt: item.prompt, choices: entry.order.map((k) => item.choices[k]), expected: { choice: item.choices[item.answer] }, explanation: [item.explanation] };
}

/** What the browser may see before answering: the question without its answer or explanation. */
export type ShownQuestion = { source: 'mcq' | string } & ({ type: 'choice'; prompt: string; choices: string[] } | { type: 'fields'; prompt: string; fields: Extract<DrillQuestion, { type: 'fields' }>['fields'] });

export function shown(entry: PlanEntry, q: DrillQuestion): ShownQuestion {
  const source = entry.type === 'mcq' ? 'mcq' : entry.kind;
  return q.type === 'choice' ? { source, type: 'choice', prompt: q.prompt, choices: q.choices } : { source, type: 'fields', prompt: q.prompt, fields: q.fields };
}

export interface QuestionResult {
  correct: boolean;
  /** The right answer, per field (MCQ: { choice }). */
  expected: Record<string, string>;
  check: CheckResult;
  explanation: string[];
}

export function checkQuestion(q: DrillQuestion, answer: Readonly<Record<string, string>>): QuestionResult {
  const check = checkAnswer(q, answer);
  return { correct: check.correct, expected: q.expected, check, explanation: q.explanation };
}
