// Every contest, in start order. Adding one = one entry here, reviewed like a
// problem (contests.test.ts validates the list).
//
// Fairness note: every problem is public (the repo is public), so a contest
// is a timed round, not a secret exam. Randomized problems help: each
// entrant gets their own variant, drawn by the server, so a copied answer
// fails. Only three problems are randomized today; prefer them.

import type { ContestSpec } from './types';

export const CONTESTS: readonly ContestSpec[] = [
  {
    slug: 'round-1',
    title: 'Round 1: from one LAN to many',
    description: 'Four problems from addressing to static routes. Two are randomized, so your network differs from everyone else\'s.',
    startsAt: '2027-01-09T14:00:00Z',
    durationMinutes: 75,
    problems: ['missing-gateway', 'static-routes', 'last-usable-host', 'join-the-lan'],
  },
];

const BY_SLUG = new Map(CONTESTS.map((c) => [c.slug, c]));
export const contestBySlug = (slug: string): ContestSpec | undefined => BY_SLUG.get(slug);
