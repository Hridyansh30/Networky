// The private problems this copy of the app can show.
//
// Open problems are in the bundle (problems/catalog). Private ones are not:
// the server lists them (GET /problems/private) and sends each one's public
// half when it is opened (GET /problems/:slug/public, or inside an attempt).
// This store keeps what arrived, so the Problems page, the XP bar and the
// problem page can treat both kinds alike through findProblem().
//
// Private problems are shown only where accounts exist: they are submitted,
// hinted and solved on the server, so without one there is nothing a learner
// could do with them past Run. accountStore calls setAvailable() once it
// knows. This file does not import accountStore (it imports the problem
// store, which imports this file).

import { create } from 'zustand';
import { api } from '../api/client';
import { problemBySlug, PROBLEMS } from '../problems/catalog';
import { fromPublicProblem, summarySchema, type ProblemSummary } from '../problems/publicHalf';
import type { ProblemSpec } from '../problems/spec';

/** A row of any problem list: open problems are full specs, private ones summaries until opened. */
export type ListedProblem = Pick<ProblemSpec, 'slug' | 'version' | 'title' | 'topic' | 'difficulty' | 'type' | 'params'> & { isPrivate?: boolean; randomized?: boolean };

type Status = 'unknown' | 'off' | 'loading' | 'ready';

interface PrivateState {
  status: Status;
  summaries: readonly ProblemSummary[];
  /** Public halves loaded so far, by slug. */
  specs: Readonly<Record<string, ProblemSpec>>;
  /** Called by accountStore: true where accounts exist (signed in, or sign-in offered). */
  setAvailable(available: boolean): Promise<void>;
  /** Parses a public half from the server and keeps it. Throws on a malformed one. */
  register(json: unknown): ProblemSpec;
}

let listing: Promise<void> | null = null;

export const usePrivateProblems = create<PrivateState>()((set) => ({
  status: 'unknown',
  summaries: [],
  specs: {},

  setAvailable(available) {
    if (!available) {
      listing = null;
      set({ status: 'off', summaries: [], specs: {} });
      return Promise.resolve();
    }
    if (listing) return listing;
    set({ status: 'loading' });
    listing = (async () => {
      try {
        const r = await api<{ problems: unknown[] }>('GET', '/problems/private');
        // A bad row is dropped, never shown half-broken. An open slug can't be private.
        const summaries = (Array.isArray(r.problems) ? r.problems : []).flatMap((p) => {
          const s = summarySchema.safeParse(p);
          return s.success && !problemBySlug(s.data.slug) ? [s.data] : [];
        });
        set({ status: 'ready', summaries });
      } catch {
        // An older server without the route, or a hiccup: show the open problems only.
        set({ status: 'ready', summaries: [] });
      }
    })();
    return listing;
  },

  register(json) {
    const spec = fromPublicProblem(json);
    if (problemBySlug(spec.slug)) throw new Error(`'${spec.slug}' is an open problem`);
    set((s) => ({ specs: { ...s.specs, [spec.slug]: spec } }));
    return spec;
  },
}));

const isListed = (slug: string) => usePrivateProblems.getState().summaries.some((s) => s.slug === slug);

/** An open problem, or a private one whose public half is loaded. */
export function findProblem(slug: string): ProblemSpec | undefined {
  return problemBySlug(slug) ?? (isListed(slug) ? usePrivateProblems.getState().specs[slug] : undefined);
}

/** Title, topic and so on of any problem this tab knows, loaded or not. */
export function findListed(slug: string): ListedProblem | undefined {
  return problemBySlug(slug) ?? listed(usePrivateProblems.getState().summaries).find((p) => p.slug === slug);
}

/**
 * The problem to open: an open one at once, a private one after fetching its
 * public half. Undefined when there is no such problem (or private problems
 * are off here). Network errors come back as a rejected promise.
 */
export async function ensureProblem(slug: string): Promise<ProblemSpec | undefined> {
  const open = problemBySlug(slug);
  if (open) return open;
  if (listing) await listing;
  if (!isListed(slug)) return undefined;
  const have = usePrivateProblems.getState().specs[slug];
  if (have) return have;
  const r = await api<{ problem: unknown }>('GET', `/problems/${encodeURIComponent(slug)}/public`);
  return usePrivateProblems.getState().register(r.problem);
}

const listed = (summaries: readonly ProblemSummary[]): ListedProblem[] => summaries.map((s) => ({ ...s, isPrivate: true }));

/** Every problem to list: the open catalog in track order, then the private ones. */
export function allProblems(summaries: readonly ProblemSummary[] = usePrivateProblems.getState().summaries): ListedProblem[] {
  return [...PROBLEMS, ...listed(summaries)];
}

/** The same, re-rendering when the private list arrives. */
export function useAllProblems(): ListedProblem[] {
  const summaries = usePrivateProblems((s) => s.summaries);
  // Memoized on the array: zustand returns the same one until it changes.
  return memo(summaries);
}

let lastIn: readonly ProblemSummary[] | null = null;
let lastOut: ListedProblem[] = [];
function memo(summaries: readonly ProblemSummary[]): ListedProblem[] {
  if (summaries !== lastIn) {
    lastIn = summaries;
    lastOut = allProblems(summaries);
  }
  return lastOut;
}

/** Test helper. */
export function resetPrivateProblems() {
  listing = null;
  lastIn = null;
  usePrivateProblems.setState({ status: 'unknown', summaries: [], specs: {} });
}
