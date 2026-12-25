// Unit practice and unit tests (src/quiz). The server draws the seed, keeps
// the plan and the answer key, and checks every answer. The browser only
// ever sees questions without answers, and an answer's verdict after it is
// final.
//
//   practice  untimed. Each answer is checked at once and explained; the
//             first answer to a question stands (no retrying until right).
//   test      timed (QUIZ_SETUP.test.minutes). Answers are saved and may be
//             changed until the deadline; nothing is checked until finish.
//             Finishing late is allowed: it grades what was saved in time.
//
// The first test counts (Kavya's rule): the first test a learner starts in
// a unit is their record. Its score is what the profile shows and it alone
// earns XP (QUIZ_SETUP.test.xpPerCorrect per right answer), as practice XP
// (source 'drill' in xp_events: the weekly board and the profile's practice
// line, not the level). Retakes are allowed, scored and explained, and
// change neither the record nor the XP. "Started", not "finished": otherwise
// a learner could open a test, read the questions, abandon it and come back
// prepared. A test left unfinished is finished for them once its time is up.
// Practice earns no XP: it shows the answers as it goes.
//
// Cost on the free plan: 1 request to start, 1 per answer, 1 to finish;
// about 12 row writes for a set of 10, bounded by SETS_PER_DAY.

import { Hono } from 'hono';
import { z } from 'zod';
import { utcDayStart } from '../../src/drills';
import { checkQuestion, planQuiz, poolItems, QUIZ_SETUP, questionOf, quizDrills, shown, UNITS, unitById, type PlanEntry, type QuestionResult, type QuizMode, type UnitId } from '../../src/quiz';
import { requireUser } from '../auth';
import { quizBank, quizItems } from '../content';
import type { AppEnv } from '../env';
import { ApiError, newId, readJson } from '../http';

export const QUIZ_LIMITS = {
  setsPerDay: 30,
  /** A practice set can be answered for this long. */
  practiceLifetimeMs: 6 * 60 * 60 * 1000,
  /** Network slack after a test's deadline. */
  graceMs: 30 * 1000,
} as const;

type Answer = Record<string, string>;

interface SetRow {
  id: string;
  user_id: string;
  unit: number;
  mode: QuizMode;
  plan: string;
  answers: string;
  total: number;
  created_at: number;
  deadline: number | null;
  finished_at: number | null;
  correct: number | null;
  counted: number;
  xp: number | null;
}

const answerSchema = z.record(z.string().regex(/^[a-z][a-z0-9-]{0,31}$/), z.string().max(200)).refine((a) => Object.keys(a).length <= 6, 'too many fields');

function load(row: SetRow) {
  const plan = JSON.parse(row.plan) as PlanEntry[];
  const answers = JSON.parse(row.answers) as (Answer | null)[];
  const bank = quizBank();
  const questions = plan.map((e) => questionOf(e, bank));
  return { plan, answers, questions };
}

/** A question removed from the bank after the set started counts as right: the learner cannot be marked down for it. */
function resultOf(q: ReturnType<typeof questionOf>, a: Answer | null): QuestionResult | { correct: true; withdrawn: true } {
  if (!q) return { correct: true, withdrawn: true };
  return checkQuestion(q, a ?? {});
}

function view(row: SetRow, now: number) {
  const { plan, answers, questions } = load(row);
  const finished = row.finished_at !== null;
  return {
    id: row.id,
    unit: row.unit,
    mode: row.mode,
    total: row.total,
    createdAt: row.created_at,
    deadline: row.deadline,
    now,
    finished,
    correct: row.correct,
    /** The unit's first test: its score is the record and it earns XP. */
    counted: row.counted === 1,
    xp: row.xp,
    questions: plan.map((e, i) => {
      const q = questions[i];
      return q ? shown(e, q) : { source: 'withdrawn', type: 'choice' as const, prompt: 'This question was withdrawn after the set started. It counts as right.', choices: [] };
    }),
    answers,
    // Verdicts: practice shows each answered question's; a test shows them all, once finished.
    results: answers.map((a, i) => (finished || (row.mode === 'practice' && a) ? resultOf(questions[i], a) : null)),
  };
}

async function getSet(c: { env: AppEnv['Bindings'] }, id: string, userId: string): Promise<SetRow> {
  const row = await c.env.DB.prepare('SELECT * FROM quiz_sets WHERE id = ? AND user_id = ?').bind(id, userId).first<SetRow>();
  if (!row) throw new ApiError(404, 'no_such_set', 'No such set.');
  return row;
}

/**
 * Score a set and record it, once. A counted test also writes its XP, in the
 * same batch, guarded so a retried finish never pays twice.
 */
async function finishSet(db: AppEnv['Bindings']['DB'], row: SetRow, now: number): Promise<void> {
  if (row.finished_at !== null) return;
  const { answers, questions } = load(row);
  const correct = answers.filter((a, i) => resultOf(questions[i], a).correct).length;
  const xp = row.counted === 1 ? correct * QUIZ_SETUP.test.xpPerCorrect : null;
  await db.batch([
    db.prepare('UPDATE quiz_sets SET finished_at = ?, correct = ?, xp = ? WHERE id = ? AND finished_at IS NULL').bind(now, correct, xp, row.id),
    db
      .prepare(
        `INSERT INTO xp_events (user_id, slug, delta, created_at, source)
         SELECT user_id, 'quiz:' || unit || ':' || id, xp, finished_at, 'drill' FROM quiz_sets
          WHERE id = ?1 AND counted = 1 AND xp > 0 AND NOT EXISTS (SELECT 1 FROM xp_events WHERE user_id = ?2 AND slug = 'quiz:' || quiz_sets.unit || ':' || quiz_sets.id)`,
      )
      .bind(row.id, row.user_id),
  ]);
}

/** Tests whose time is up but were never finished: finish them, so a walked-away first test still counts. */
async function finishExpired(db: AppEnv['Bindings']['DB'], userId: string, now: number): Promise<void> {
  const { results } = await db
    .prepare("SELECT * FROM quiz_sets WHERE user_id = ? AND mode = 'test' AND finished_at IS NULL AND deadline < ? LIMIT 20")
    .bind(userId, now - QUIZ_LIMITS.graceMs)
    .all<SetRow>();
  for (const row of results) await finishSet(db, row, now);
}

export const quizRoutes = new Hono<AppEnv>()
  /** The course units: what each covers, how many MCQs it has, and the practice that goes with it. Public. */
  .get('/units', (c) => {
    const items = quizItems();
    c.header('Cache-Control', 'public, max-age=60');
    return c.json({
      units: UNITS.map((u) => ({ ...u, mcqs: poolItems(items, u.id, 'practice').length, testMcqs: poolItems(items, u.id, 'test').length, numericals: quizDrills(u.id) })),
      practice: { mcq: QUIZ_SETUP.practice.mcq, numericals: QUIZ_SETUP.practice.numericals },
      test: { mcq: QUIZ_SETUP.test.mcq, numericals: QUIZ_SETUP.test.numericals, minutes: QUIZ_SETUP.test.minutes, xpPerCorrect: QUIZ_SETUP.test.xpPerCorrect },
    });
  })

  /** Start a practice set or a test for one unit. */
  .post('/units/:unit/sets', async (c) => {
    const user = requireUser(c);
    const unit = unitById(Number(c.req.param('unit')));
    if (!unit) throw new ApiError(404, 'no_such_unit', 'No such unit.');
    const { mode } = await readJson(c, z.object({ mode: z.enum(['practice', 'test']) }).strict(), 256);
    const now = c.var.deps.now();
    const db = c.env.DB;
    const started = await db.prepare('SELECT COUNT(*) AS n FROM quiz_sets WHERE user_id = ? AND created_at >= ?').bind(user.id, utcDayStart(now)).first<{ n: number }>();
    if ((started?.n ?? 0) >= QUIZ_LIMITS.setsPerDay) throw new ApiError(429, 'too_many_sets', `At most ${QUIZ_LIMITS.setsPerDay} practice sets and tests a day. They reset at 00:00 UTC.`);
    if (mode === 'test') {
      await finishExpired(db, user.id, now);
      // One test at a time per unit: a second one while the first runs would let a learner see two question sets.
      const running = await db.prepare("SELECT id FROM quiz_sets WHERE user_id = ? AND unit = ? AND mode = 'test' AND finished_at IS NULL").bind(user.id, unit.id).first<{ id: string }>();
      if (running) throw new ApiError(409, 'test_running', 'You already have this unit\'s test running. Resume it or finish it first.');
    }
    const seed = new DataView(c.var.deps.randomBytes(4).buffer).getUint32(0);
    const plan = planQuiz(unit.id as UnitId, mode, seed, quizItems());
    if (!plan.length) throw new ApiError(409, 'no_questions', 'This unit has no questions yet.');
    const id = newId(c);
    const deadline = mode === 'test' ? now + QUIZ_SETUP.test.minutes * 60_000 : null;
    // counted: the first test ever started in this unit. Decided inside the INSERT, so two racing starts cannot both count (and the unique index backs it up).
    await db
      .prepare(
        `INSERT INTO quiz_sets (id, user_id, unit, mode, plan, answers, total, created_at, deadline, counted)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9,
                CASE WHEN ?4 = 'test' AND NOT EXISTS (SELECT 1 FROM quiz_sets WHERE user_id = ?2 AND unit = ?3 AND counted = 1) THEN 1 ELSE 0 END`,
      )
      .bind(id, user.id, unit.id, mode, JSON.stringify(plan), JSON.stringify(plan.map(() => null)), plan.length, now, deadline)
      .run();
    return c.json({ set: view((await getSet(c, id, user.id))!, now) }, 201);
  })

  /** A set as it stands: to resume after a reload. */
  .get('/quiz-sets/:id', async (c) => {
    const user = requireUser(c);
    return c.json({ set: view(await getSet(c, c.req.param('id'), user.id), c.var.deps.now()) });
  })

  /**
   * Answer one question. Practice: checked and explained at once, and the
   * first answer stands. Test: saved, changeable until the deadline, checked
   * at the finish.
   */
  .post('/quiz-sets/:id/answers/:index', async (c) => {
    const user = requireUser(c);
    const { answer } = await readJson(c, z.object({ answer: answerSchema }).strict(), 4 * 1024);
    const row = await getSet(c, c.req.param('id'), user.id);
    const index = Number(c.req.param('index'));
    if (!Number.isInteger(index) || index < 0 || index >= row.total) throw new ApiError(404, 'no_such_question', 'No such question in this set.');
    if (row.finished_at !== null) throw new ApiError(409, 'finished', 'This set is finished.');
    const now = c.var.deps.now();
    if (row.mode === 'test' && now > row.deadline! + QUIZ_LIMITS.graceMs) throw new ApiError(409, 'time_up', 'Time is up: this answer was not saved. Finish the test to see your score.');
    if (row.mode === 'practice' && now - row.created_at > QUIZ_LIMITS.practiceLifetimeMs) throw new ApiError(409, 'set_expired', 'This set was started more than 6 hours ago. Start a new one.');
    const { answers, questions } = load(row);
    if (row.mode === 'practice' && answers[index]) {
      // Already answered (a retry, or a second tab): the first answer stands.
      return c.json({ index, answer: answers[index], result: resultOf(questions[index], answers[index]) });
    }
    answers[index] = answer;
    // Practice: only if still unanswered, so two tabs racing keep the first answer.
    const guard = row.mode === 'practice' ? ` AND json_extract(answers, '$[${index}]') IS NULL` : '';
    const r = await c.env.DB.prepare(`UPDATE quiz_sets SET answers = ? WHERE id = ? AND finished_at IS NULL${guard}`).bind(JSON.stringify(answers), row.id).run();
    if (!r.meta.changes) {
      const now2 = load(await getSet(c, row.id, user.id));
      return c.json({ index, answer: now2.answers[index], result: row.mode === 'practice' ? resultOf(now2.questions[index], now2.answers[index]) : null });
    }
    return c.json({ index, answer, result: row.mode === 'practice' ? resultOf(questions[index], answer) : null });
  })

  /** Finish: every question is checked (unanswered ones are wrong) and the score is recorded, once. */
  .post('/quiz-sets/:id/finish', async (c) => {
    const user = requireUser(c);
    const row = await getSet(c, c.req.param('id'), user.id);
    const now = c.var.deps.now();
    await finishSet(c.env.DB, row, now);
    return c.json({ set: view(await getSet(c, row.id, user.id), now) });
  })

  /** Your progress per unit: practice accuracy, and recent and best test scores. */
  .get('/me/units', async (c) => {
    const user = requireUser(c);
    const db = c.env.DB;
    await finishExpired(db, user.id, c.var.deps.now());
    const { results } = await db
      .prepare('SELECT id, unit, mode, total, correct, finished_at, counted, xp FROM quiz_sets WHERE user_id = ? AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 500')
      .bind(user.id)
      .all<{ id: string; unit: number; mode: QuizMode; total: number; correct: number; finished_at: number; counted: number; xp: number | null }>();
    const open = await db
      .prepare('SELECT id, unit, mode, deadline, created_at FROM quiz_sets WHERE user_id = ? AND finished_at IS NULL AND created_at >= ? ORDER BY created_at DESC')
      .bind(user.id, c.var.deps.now() - QUIZ_LIMITS.practiceLifetimeMs)
      .all<{ id: string; unit: number; mode: QuizMode; deadline: number | null; created_at: number }>();
    const units = UNITS.map((u) => {
      const mine = results.filter((r) => r.unit === u.id);
      const practice = mine.filter((r) => r.mode === 'practice');
      const tests = mine.filter((r) => r.mode === 'test');
      const first = tests.find((t) => t.counted === 1);
      return {
        id: u.id,
        practice: { sets: practice.length, answered: practice.reduce((n, r) => n + r.total, 0), correct: practice.reduce((n, r) => n + r.correct, 0) },
        /** The first test: the record. Retakes never replace it. */
        record: first ? { correct: first.correct, total: first.total, xp: first.xp ?? 0, finishedAt: first.finished_at } : null,
        tests: tests.slice(0, 5).map((t) => ({ id: t.id, correct: t.correct, total: t.total, finishedAt: t.finished_at, counted: t.counted === 1 })),
        open: open.results.filter((o) => o.unit === u.id).map((o) => ({ id: o.id, mode: o.mode, deadline: o.deadline })),
      };
    });
    return c.json({ units });
  });
