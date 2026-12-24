// The contest problem being solved (phase 8). Kept apart from problemStore on
// purpose: a contest attempt has no hints, no solution, no XP and no local
// progress, and mixing those rules into the practice store's two modes would
// make both harder to reason about.
//
// Run grades here in the worker (shown tests, free, records nothing), exactly
// like practice. Submit always goes to the server, which also decides whether
// your window is still open: the timer on the page is only a display.

import { create } from 'zustand';
import { api, ApiError, newSubmissionId } from '../api/client';
import type { ContestAttempt, ContestDetail } from '../api/types';
import { gradeAsync } from '../grading/gradeClient';
import type { GradeReport } from '../grading/types';
import { deserialize, serialize, type NetworkyFile } from '../model/serialize';
import { problemBySlug } from '../problems/catalog';
import { instantiate } from '../problems/params';
import type { Variant } from './problemStore';
import { useProjectStore } from './projectStore';
import { REMOTE_AUTOSAVE_MS } from './remoteProgress';
import { useSimStore } from './simStore';
import { useTopologyStore } from './topologyStore';

interface ContestState {
  contest: string | null;
  attemptId: string | null;
  variant: Variant | null;
  detail: ContestDetail | null;
  /** serverNow - Date.now() when the detail was read: the page's clock follows the server's. */
  clockOffset: number;
  report: GradeReport | null;
  grading: 'run' | 'submit' | null;
  error: string | null;
  /** Loads the contest (entry, problems, your best). */
  load(contest: string): Promise<ContestDetail | null>;
  open(contest: string, problem: string): Promise<boolean>;
  close(): void;
  run(): Promise<void>;
  submit(): Promise<void>;
  flush(): Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
let unsubscribe: (() => void) | undefined;

const networkNow = () => {
  const { topology, layout } = useTopologyStore.getState();
  return serialize({ topology, layout });
};

const message = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

export const useContestStore = create<ContestState>()((set, get) => ({
  contest: null,
  attemptId: null,
  variant: null,
  detail: null,
  clockOffset: 0,
  report: null,
  grading: null,
  error: null,

  async load(contest) {
    try {
      const detail = await api<ContestDetail>('GET', `/contests/${contest}`);
      set({ detail, clockOffset: detail.serverNow - Date.now() });
      return detail;
    } catch (e) {
      set({ error: message(e) });
      return null;
    }
  },

  async open(contest, problem) {
    const spec = problemBySlug(problem);
    if (!spec) return false;
    set({ error: null, report: null, grading: null });
    try {
      const { attempt } = await api<{ attempt: ContestAttempt }>('POST', `/contests/${contest}/problems/${problem}/attempt`, {});
      const variant = instantiate(spec, attempt.seed ?? undefined) as Variant;
      let file: NetworkyFile | null = null;
      if (attempt.network) {
        try {
          file = deserialize(attempt.network);
        } catch {
          file = null;
        }
      }
      file ??= { topology: variant.start(variant.values), layout: { ...(variant.layout ?? {}) } };
      useTopologyStore.getState().replaceAll(file);
      const t = useTopologyStore.getState();
      // `problem` marks the workspace as not-the-playground, so leaving never asks to save a project.
      useProjectStore.setState({ id: undefined, name: spec.title, lab: undefined, problem: problem, savedTopology: t.topology, savedLayout: t.layout });
      useSimStore.getState().setMode('realtime');
      set({ contest, attemptId: attempt.id, variant });
      await get().load(contest);
      unsubscribe?.();
      unsubscribe = useTopologyStore.subscribe((s, prev) => {
        if (s.topology === prev.topology && s.layout === prev.layout) return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => void get().flush(), REMOTE_AUTOSAVE_MS);
      });
      return true;
    } catch (e) {
      set({ error: message(e) });
      return false;
    }
  },

  close() {
    void get().flush();
    unsubscribe?.();
    unsubscribe = undefined;
    set({ attemptId: null, variant: null, report: null, grading: null, error: null });
  },

  async flush() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const id = get().attemptId;
    if (!id || !get().detail?.entry?.open) return;
    try {
      await api('PUT', `/contest-attempts/${id}/network`, { network: networkNow() });
    } catch {
      // A missed autosave is not worth an error: Submit sends the network anyway.
    }
  },

  async run() {
    const v = get().variant;
    if (!v || get().grading) return;
    set({ grading: 'run', error: null });
    try {
      const report = await gradeAsync({ slug: v.slug, seed: v.seed, scope: 'run', topology: useTopologyStore.getState().topology });
      if (get().variant === v) set({ report, grading: null });
    } catch (e) {
      set({ grading: null, error: message(e) });
    }
  },

  async submit() {
    const v = get().variant;
    const id = get().attemptId;
    const contest = get().contest;
    if (!v || !id || !contest || get().grading) return;
    clearTimeout(saveTimer);
    set({ grading: 'submit', error: null });
    try {
      const r = await api<{ report: GradeReport }>('POST', `/contest-attempts/${id}/submissions`, { submissionId: newSubmissionId(), network: networkNow() });
      if (get().variant !== v) return;
      set({ report: r.report, grading: null });
      await get().load(contest);
    } catch (e) {
      set({ grading: null, error: message(e) });
      if (e instanceof ApiError && e.code === 'window_closed') await get().load(contest);
    }
  },
}));

/** Test helper. */
export function resetContestStore() {
  unsubscribe?.();
  unsubscribe = undefined;
  clearTimeout(saveTimer);
  useContestStore.setState({ contest: null, attemptId: null, variant: null, detail: null, clockOffset: 0, report: null, grading: null, error: null });
}
