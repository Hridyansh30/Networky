// The quality bar for a private content pack (docs/private-content.md).
//
// The same bar as the public catalog (verify.ts: valid, start unsolved,
// reference 100%, every wrong solution caught, on many seeds), plus what only
// matters for private problems:
//   - the public half parses, and leaks none of the secret parts: no hint, no
//     written solution, no predict explanation, no hidden test's id or check,
//     no reference network;
//   - Run on the public half gives exactly the shown-test results the full
//     spec gives, so the browser and the server agree;
//   - slugs are unique and never an open problem's.
//
// Used by the pack's own test (content-template/content.test.ts, copied into
// the private repo) and by the server tests. Test-only: nothing in the app
// imports it.

import { registry, type CheckRegistry } from '../grading/checks';
import { grade } from '../grading/grade';
import { serialize } from '../model/serialize';
import { PROBLEMS, TOPICS } from './catalog';
import { instantiate } from './params';
import { fromPublicProblem, toPublicProblem } from './publicHalf';
import { visibilityOf, type ProblemSpec } from './spec';
import { verifyProblem } from './verify';

const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7919 + 1);

/** Secret strings shorter than this are not searched for: "no shutdown" may well be in a statement. */
const MIN_SECRET = 16;

export function checkPrivatePack(problems: readonly ProblemSpec[], opts: { only?: 'slugs'; seeds?: readonly number[]; checks?: CheckRegistry } = {}): string[] {
  const out: string[] = [];
  const open = new Set(PROBLEMS.map((p) => p.slug));
  const seen = new Set<string>();
  for (const p of problems) {
    if (open.has(p.slug)) out.push(`${p.slug}: an open problem already uses this slug`);
    if (seen.has(p.slug)) out.push(`${p.slug}: slug used twice in this pack`);
    seen.add(p.slug);
  }
  if (opts.only === 'slugs') return out;
  const checks = opts.checks ?? registry();
  const seeds = opts.seeds ?? SEEDS;
  for (const p of problems) out.push(...checkOne(p, seeds, checks));
  return out;
}

function checkOne(spec: ProblemSpec, seeds: readonly number[], checks: CheckRegistry): string[] {
  const out = verifyProblem(spec, seeds, checks);
  if (out.length) return out;
  if (!(TOPICS as readonly string[]).includes(spec.topic)) out.push(`${spec.slug}: unknown topic '${spec.topic}'`);
  if (spec.publicHalf) out.push(`${spec.slug}: a pack problem must be a full spec, not a public half`);
  if (spec.type === 'predict' ? !spec.questions?.every((q) => q.explanation) : !spec.solution) out.push(`${spec.slug}: needs a written solution (predict: an explanation per question)`);

  for (const seed of spec.params ? seeds : [null]) {
    const at = seed === null ? spec.slug : `${spec.slug} seed ${seed}`;
    const v = instantiate(spec, seed ?? undefined);
    const start = v.start(v.values);
    for (const id of Object.keys(start.devices)) {
      if (id !== start.devices[id].hostname) out.push(`${at}: device id ${id} is not its hostname (use Draft({ stableIds: true }))`);
      if (!spec.layout?.[id]) out.push(`${at}: ${id} has no position in the layout`);
    }
    const pub = toPublicProblem(spec, v, checks, seed);
    const json = JSON.stringify(pub);
    if (/\{\{/.test(json)) out.push(`${at}: an unfilled {{placeholder}} in the public half`);

    // Nothing secret survives the conversion.
    const shownParams = new Set(pub.tests.filter((t) => t.visibility === 'shown').map((t) => JSON.stringify(t.check.params)));
    const secrets: [string, string][] = [
      ...v.requirements.flatMap((r) => r.hints.map((h, i): [string, string] => [`hint ${i + 1} of ${r.id}`, h])),
      ...(v.solution ? [['the solution', v.solution] as [string, string]] : []),
      ...(v.questions ?? []).map((q): [string, string] => [`the explanation of ${q.id}`, q.explanation]),
      // A predict problem's network IS its start network: nothing to hide.
      ...(v.type === 'predict' ? [] : [['the reference network', serialize({ topology: v.reference(v.values), layout: { ...(v.layout ?? {}) } })] as [string, string]]),
    ];
    const publicIds = new Set([...v.requirements.map((r) => r.id), ...pub.tests.filter((t) => t.visibility === 'shown').map((t) => t.id)]);
    for (const t of v.tests) {
      if (visibilityOf(t, v.difficulty, checks) === 'shown') continue;
      // Ids are short, so they are searched for as JSON strings, whatever their length.
      if (!publicIds.has(t.id) && json.includes(`"${t.id}"`)) out.push(`${at}: the public half contains hidden test ${t.id}'s id`);
      const params = JSON.stringify(t.check.params);
      if (!shownParams.has(params)) secrets.push([`hidden test ${t.id}'s check`, params]);
    }
    for (const [what, s] of secrets) if (s.length >= MIN_SECRET && json.includes(s) && s !== pub.network) out.push(`${at}: the public half contains ${what}`);
    if (v.type !== 'predict' && serialize({ topology: v.reference(v.values), layout: { ...(v.layout ?? {}) } }) === pub.network) out.push(`${at}: the start network already is the reference`);

    // The browser's Run must agree with the server's on the shown tests.
    let client: ProblemSpec;
    try {
      client = fromPublicProblem(JSON.parse(json));
    } catch (e) {
      out.push(`${at}: the public half does not parse: ${(e as Error).message}`);
      continue;
    }
    if (v.type === 'predict') continue;
    for (const [name, net] of [['start', start], ['reference', v.reference(v.values)]] as const) {
      const full = grade(net, v, { scope: 'run', checks, seed: seed ?? undefined }).tests.map((t) => [t.id, t.pass]);
      const browser = grade(net, client, { scope: 'run', checks, seed: seed ?? undefined }).tests.map((t) => [t.id, t.pass]);
      if (JSON.stringify(full) !== JSON.stringify(browser)) out.push(`${at}: Run on the ${name} network differs between the public half and the full spec`);
    }
  }
  return out;
}
