// The bar every MCQ bank must clear before it ships (the private pack's
// tests call this). Returns problems as sentences; an empty list is a pass.

import { QUIZ_SETUP, poolItems } from './build';
import { UNIT_IDS, mcqItemSchema, type McqItem, type QuizMode } from './types';

/** Words that make an option guessable without knowing anything ("all of the above" is right far too often). */
const GIVEAWAYS = /\b(all|none) of the above\b/i;

export function checkQuizBank(items: readonly McqItem[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, number>();
  const prompts = new Map<string, string>();
  items.forEach((item, n) => {
    const where = `item ${n + 1} (${item?.id ?? 'no id'})`;
    const parsed = mcqItemSchema.safeParse(item);
    if (!parsed.success) {
      out.push(`${where}: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'item'} ${i.message}`).join('; ')}`);
      return;
    }
    if (seen.has(item.id)) out.push(`${where}: the id is already used by item ${seen.get(item.id)! + 1}`);
    seen.set(item.id, n);
    const key = item.prompt.trim().toLowerCase();
    if (prompts.has(key)) out.push(`${where}: the same prompt as ${prompts.get(key)}`);
    prompts.set(key, item.id);
    // Every set shuffles the options, so an option that only makes sense in one position is broken.
    if (item.choices.some((c) => GIVEAWAYS.test(c) || /\b(both )?[a-d] and [a-d]\b/i.test(c))) out.push(`${where}: an option refers to other options or their position; options are shuffled, so write each one on its own`);
    if (/\boption [a-f]\b|\b\([a-f]\)/i.test(item.explanation)) out.push(`${where}: the explanation names an option by letter; options are shuffled, so name it by its text`);
    const right = item.choices[item.answer];
    if (item.choices.every((c, i) => i === item.answer || c.length * 2 < right.length)) out.push(`${where}: the right option is more than twice as long as every other one, which gives it away`);
  });
  return out;
}

/**
 * Units whose pools are too small to fill a set: a short pool makes a shorter
 * set, and a test pool exactly one test big gives every learner the same
 * questions (pass a bigger `want.test` to require a margin). The private pack
 * requires an empty list; the template's sample bank does not.
 */
export function bankShortfalls(items: readonly McqItem[], want: Record<QuizMode, number> = { practice: QUIZ_SETUP.practice.mcq, test: QUIZ_SETUP.test.mcq }): string[] {
  const out: string[] = [];
  for (const unit of UNIT_IDS) {
    for (const mode of ['practice', 'test'] as const) {
      const have = poolItems(items, unit, mode).length;
      if (have < want[mode]) out.push(`unit ${unit}: ${have} ${mode} MCQs, needs at least ${want[mode]}`);
    }
  }
  return out;
}
