// The AI tutor: a few questions a day about the problem you are working on.
//
// Cost control is the whole design. The free Workers AI plan gives the
// ACCOUNT 10,000 neurons a day, about 450 answers for the whole site. So:
//   - signed-in learners only (a guest has no identity to cap),
//   - a daily cap per learner AND a daily cap for the site,
//   - the allowance is reserved BEFORE the model is called and given back
//     if the call fails, so racing requests can never overspend it.
//
// What the model may see is decided in server/tutor/prompt.ts.

import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { grade } from '../../src/grading/grade';
import type { GradeReport } from '../../src/grading/types';
import { deserialize } from '../../src/model/serialize';
import type { Topology } from '../../src/model/types';
import { requireUser } from '../auth';
import type { AppEnv } from '../env';
import { ApiError, readJson } from '../http';
import { workersAiModel, type TutorModel } from '../tutor/model';
import { buildMessages, PROMPT_LIMITS } from '../tutor/prompt';
import { refuseIfInContest } from '../contestLock';
import { hintsOf, hintTexts, LIMITS, loadAttempt } from './problems';

export const TUTOR_LIMITS = {
  perLearnerPerDay: 5,
  /** About 22 neurons an answer: 400 answers is about 8,800 of the 10,000 free neurons, leaving room for retries and longer prompts. */
  sitePerDay: 400,
  answerChars: 2000,
} as const;

const SITE = '*';

/** The UTC day a time falls on, as 'YYYY-MM-DD'. Caps reset at 00:00 UTC, like Workers AI's own allowance. */
export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The tutor is on when there is a database to count in and a model to ask. */
export function tutorModel(c: Context<AppEnv>): TutorModel | null {
  return c.env.DB && c.env.AI ? workersAiModel(c.env.AI) : null;
}

/** Takes one from the allowance if any is left. Atomic: the WHERE runs inside the upsert. */
async function reserve(c: Context<AppEnv>, day: string, who: string, cap: number): Promise<boolean> {
  const r = await c.env.DB.prepare(
    `INSERT INTO tutor_usage (day, user_id, count) VALUES (?1, ?2, 1)
     ON CONFLICT (day, user_id) DO UPDATE SET count = count + 1 WHERE count < ?3`,
  )
    .bind(day, who, cap)
    .run();
  return r.meta.changes > 0;
}

async function giveBack(c: Context<AppEnv>, day: string, who: string) {
  await c.env.DB.prepare('UPDATE tutor_usage SET count = count - 1 WHERE day = ? AND user_id = ? AND count > 0').bind(day, who).run();
}

async function usedToday(c: Context<AppEnv>, day: string, who: string): Promise<number> {
  const r = await c.env.DB.prepare('SELECT count FROM tutor_usage WHERE day = ? AND user_id = ?').bind(day, who).first<{ count: number }>();
  return r?.count ?? 0;
}

export const tutorRoutes = new Hono<AppEnv>()
  /** How many questions you have left today. */
  .get('/me/tutor', async (c) => {
    const user = requireUser(c);
    const on = !!tutorModel(c);
    const used = on ? await usedToday(c, utcDay(c.var.deps.now()), user.id) : 0;
    return c.json({ enabled: on, perDay: TUTOR_LIMITS.perLearnerPerDay, left: on ? Math.max(0, TUTOR_LIMITS.perLearnerPerDay - used) : 0 });
  })

  .post('/attempts/:id/tutor', async (c) => {
    const user = requireUser(c);
    const model = tutorModel(c);
    if (!model) throw new ApiError(404, 'tutor_off', 'The tutor is not switched on for this site.');
    const { attempt, variant } = await loadAttempt(c, user, c.req.param('id'));
    // A predict problem's answers follow directly from its start network, which
    // the model would see: asking the tutor would be asking for the answer.
    if (variant.type === 'predict') throw new ApiError(400, 'predict_problem', 'The tutor does not help with predict problems: work the answer out, then read the explanation.');
    await refuseIfInContest(c, user.id, attempt.slug);
    const body = await readJson(
      c,
      z.object({ question: z.string().trim().min(3).max(PROMPT_LIMITS.questionChars), network: z.string().max(LIMITS.bodyBytes) }).strict(),
      LIMITS.bodyBytes + 2048,
    );

    let topology: Topology;
    try {
      topology = deserialize(body.network).topology;
    } catch (e) {
      throw new ApiError(400, 'bad_network', (e as Error).message);
    }
    if (Object.keys(topology.devices).length > LIMITS.maxDevices) throw new ApiError(400, 'too_many_devices', `At most ${LIMITS.maxDevices} devices.`);

    const day = utcDay(c.var.deps.now());
    if (!(await reserve(c, day, user.id, TUTOR_LIMITS.perLearnerPerDay)))
      throw new ApiError(429, 'tutor_limit', `You have used your ${TUTOR_LIMITS.perLearnerPerDay} tutor questions for today. They come back at 00:00 UTC.`);
    if (!(await reserve(c, day, SITE, TUTOR_LIMITS.sitePerDay))) {
      await giveBack(c, day, user.id);
      throw new ApiError(429, 'tutor_busy', 'The tutor has answered all the questions it can today. It is back at 00:00 UTC; the hints still work.');
    }

    // Run, not Submit: only the SHOWN tests, the same ones the learner sees.
    const report: GradeReport = grade(topology, variant, { scope: 'run', seed: attempt.seed ?? undefined });
    const hints = hintTexts(variant, await hintsOf(c, user.id, attempt.slug));
    const messages = buildMessages(
      {
        title: variant.title,
        statement: variant.statement,
        requirements: variant.requirements.map((r) => ({ id: r.id, text: r.text })),
        tests: report.tests,
        networkError: report.networkError,
        network: topology,
        hints,
      },
      body.question,
    );

    let answer: string;
    try {
      answer = (await model.answer(messages)).trim();
      if (!answer) throw new Error('empty answer');
    } catch (e) {
      // Nothing was delivered, so nothing is charged.
      await giveBack(c, day, user.id);
      await giveBack(c, day, SITE);
      console.error('tutor:', e);
      throw new ApiError(503, 'tutor_unavailable', 'The tutor could not answer just now. This question was not counted.');
    }
    const left = Math.max(0, TUTOR_LIMITS.perLearnerPerDay - (await usedToday(c, day, user.id)));
    return c.json({ answer: answer.slice(0, TUTOR_LIMITS.answerChars), left });
  });
