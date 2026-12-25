import { describe, expect, it } from 'vitest';
import { drillKind } from '../drills';
import { TOPICS } from '../problems/catalog';
import { bankShortfalls, checkQuestion, checkQuizBank, planQuiz, questionOf, QUIZ_SETUP, quizDrills, shown, UNITS, type McqItem } from '.';
import { problemBySlug } from '../problems/catalog';

const item = (id: string, unit: McqItem['unit'], extra: Partial<McqItem> = {}): McqItem => ({
  id,
  unit,
  prompt: `Question ${id}: which one is right?`,
  choices: ['right one', 'wrong one', 'other wrong', 'last wrong'],
  answer: 0,
  explanation: 'Because it is the right one.',
  ...extra,
});
const BANK = [...Array.from({ length: 14 }, (_, i) => item(`q${i}`, 1)), ...Array.from({ length: 12 }, (_, i) => item(`t${i}`, 1, { pool: 'test' }))];
const MAP = new Map(BANK.map((i) => [i.id, i]));

describe('quiz sets', () => {
  it('are the same for the same seed and differ between seeds', () => {
    expect(planQuiz(1, 'test', 7, BANK)).toEqual(planQuiz(1, 'test', 7, BANK));
    expect(planQuiz(1, 'test', 7, BANK)).not.toEqual(planQuiz(1, 'test', 8, BANK));
  });

  it('never repeat an MCQ, take the setup size, then add numericals from the unit', () => {
    const plan = planQuiz(1, 'test', 42, BANK);
    const mcqs = plan.filter((e) => e.type === 'mcq');
    expect(mcqs).toHaveLength(QUIZ_SETUP.test.mcq);
    expect(new Set(mcqs.map((e) => e.type === 'mcq' && e.id)).size).toBe(mcqs.length);
    const drills = plan.filter((e) => e.type === 'drill');
    expect(drills).toHaveLength(QUIZ_SETUP.test.numericals);
    expect(drills.every((e) => e.type === 'drill' && quizDrills(1).includes(e.kind) && e.level === 2)).toBe(true);
  });

  it('shuffle options so the right one is not always in the same place', () => {
    const places = new Set<number>();
    for (let seed = 0; seed < 50; seed++) {
      for (const e of planQuiz(1, 'practice', seed, BANK)) {
        if (e.type !== 'mcq') continue;
        const q = questionOf(e, MAP)!;
        if (q.type === 'choice') places.add(q.choices.indexOf(q.expected.choice));
      }
    }
    expect(places).toEqual(new Set([0, 1, 2, 3]));
  });

  it('show a question without its answer, and check an answer by the option text', () => {
    const e = planQuiz(1, 'practice', 3, BANK)[0];
    const q = questionOf(e, MAP)!;
    const s = shown(e, q);
    expect(JSON.stringify(s)).not.toContain('Because');
    expect(s).not.toHaveProperty('expected');
    expect(checkQuestion(q, { choice: 'right one' }).correct).toBe(true);
    expect(checkQuestion(q, { choice: 'wrong one' }).correct).toBe(false);
  });

  it('keep test questions out of practice and practice questions out of tests', () => {
    const pool = (mode: 'practice' | 'test') => new Set(BANK.filter((i) => (i.pool ?? 'practice') === mode).map((i) => i.id));
    for (let seed = 1; seed <= 200; seed++) {
      for (const mode of ['practice', 'test'] as const) {
        const ids = planQuiz(1, mode, seed, BANK).flatMap((e) => (e.type === 'mcq' ? [e.id] : []));
        expect(ids).toHaveLength(QUIZ_SETUP[mode].mcq);
        expect(ids.every((id) => pool(mode).has(id)), `${mode} seed ${seed}`).toBe(true);
      }
    }
    // A unit with only practice questions gets tests with numericals only, never practice MCQs.
    expect(planQuiz(2, 'test', 1, [item('a', 2)]).some((e) => e.type === 'mcq')).toBe(false);
  });

  it('report units whose pools cannot fill a set', () => {
    const small = bankShortfalls(BANK);
    expect(small).not.toContain(expect.stringMatching(/^unit 1:/));
    expect(small).toContain('unit 2: 0 test MCQs, needs at least 10');
    expect(bankShortfalls(BANK, { practice: 8, test: 13 })).toContain('unit 1: 12 test MCQs, needs at least 13');
  });

  it('come out shorter for a small bank, and empty for a unit with nothing', () => {
    expect(planQuiz(2, 'practice', 1, [item('a', 2)])).toHaveLength(1);
    expect(planQuiz(2, 'practice', 1, [])).toEqual([]);
  });

  it('lose a question that left the bank, rather than show a different one', () => {
    const e = planQuiz(1, 'practice', 3, BANK)[0];
    expect(questionOf(e, new Map())).toBeUndefined();
  });
});

describe('the course units', () => {
  it('name drills and problems that exist', () => {
    for (const u of UNITS) {
      for (const k of u.drills) expect(drillKind(k), `unit ${u.id}: drill ${k}`).toBeDefined();
      // Private slugs are listed too; only the open ones can be checked here.
      for (const s of u.problems) if (!['game-night-lan', 'publish-two-servers', 'plant-floor-three-faults'].includes(s)) expect(problemBySlug(s), `unit ${u.id}: ${s}`).toBeDefined();
    }
    expect(UNITS.map((u) => u.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(TOPICS.length).toBeGreaterThan(0);
  });
});

describe('checkQuizBank', () => {
  it('passes a good bank', () => expect(checkQuizBank(BANK)).toEqual([]));
  it('catches broken and unfair items', () => {
    const out = checkQuizBank([
      item('a', 1),
      item('a', 1, { prompt: 'Another prompt entirely here?' }),
      item('b', 1, { answer: 4 }),
      item('c', 1, { choices: ['x', 'X', 'y'] }),
      item('d', 1, { choices: ['All of the above', 'one', 'two'] }),
      item('e', 1, { explanation: 'Option B is right because...' }),
      item('f', 1, { choices: ['a very long and precise right answer', 'no', 'nope'] }),
      item('g', 1, { prompt: 'Question a: which one is right?' }),
    ]);
    expect(out.join('\n')).toMatch(/item 2 \(a\): the id is already used/);
    expect(out.join('\n')).toMatch(/item 3 \(b\).*answer is not one of the choices/);
    expect(out.join('\n')).toMatch(/item 4 \(c\).*distinct/);
    expect(out.join('\n')).toMatch(/item 5 \(d\).*refers to other options/);
    expect(out.join('\n')).toMatch(/item 6 \(e\).*by letter/);
    expect(out.join('\n')).toMatch(/item 7 \(f\).*gives it away/);
    expect(out.join('\n')).toMatch(/item 8 \(g\): the same prompt as a/);
  });
});
