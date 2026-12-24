// A tiny hash router:
//   #/                      the problem list (the default page, like LeetCode's problem set)
//   #/problems              the problem list (#/home, an old link, lands here too)
//   #/problems/<slug>       one problem, in the workspace
//   #/learn                 tracks and labs
//   #/playground            the free workspace (#/workspace still works: old links)
//   #/workspace/<projectId> a saved project
//   #/projects              saved projects
//   #/lab/<labId>           a deep link that opens a sample lab (see app/LabLink.tsx)
//   #/u/<handle>            a learner's profile (public half; the owner also sees the private half)
//   #/drills                the drill picker
//   #/drills/<kind>?level=2[&seed=N]  one drill set (a seed replays that exact set)
//   #/contests              the contest list (phase 8)
//   #/contests/<slug>       one contest: start, problems, board
//   #/contests/<slug>/<problem>  a contest problem, in the workspace
// Hash routing works from any static host or folder (no server rewrites needed).

import { useSyncExternalStore } from 'react';

export type Route =
  | { page: 'projects' }
  | { page: 'learn' }
  | { page: 'workspace'; projectId?: string }
  | { page: 'lab'; labId?: string }
  | { page: 'problems' }
  | { page: 'leaderboard' }
  | { page: 'problem'; slug: string }
  | { page: 'profile'; handle: string }
  | { page: 'drills' }
  | { page: 'drill'; kind: string; level: 1 | 2 | 3; seed?: number }
  | { page: 'contests' }
  | { page: 'contest'; slug: string }
  | { page: 'contest-problem'; slug: string; problem: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

const KIND = /^[a-z0-9][a-z0-9-]{0,40}$/;
const HANDLE = /^[A-Za-z0-9-]{1,39}$/;

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  switch (parts[0]) {
    case 'projects':
      return { page: 'projects' };
    case 'learn':
      return { page: 'learn' };
    case 'lab':
      return { page: 'lab', labId: parts[1] && ID.test(parts[1]) ? parts[1] : undefined };
    case 'problems':
      return parts[1] && SLUG.test(parts[1]) ? { page: 'problem', slug: parts[1] } : { page: 'problems' };
    case 'leaderboard':
      return { page: 'leaderboard' };
    case 'contests':
      if (!parts[1] || !SLUG.test(parts[1])) return { page: 'contests' };
      return parts[2] && SLUG.test(parts[2]) ? { page: 'contest-problem', slug: parts[1], problem: parts[2] } : { page: 'contest', slug: parts[1] };
    case 'u':
      return parts[1] && HANDLE.test(parts[1]) ? { page: 'profile', handle: parts[1] } : { page: 'problems' };
    case 'drills': {
      if (!parts[1] || !KIND.test(parts[1])) return { page: 'drills' };
      const q = new URLSearchParams(query);
      const level = Number(q.get('level'));
      const seed = q.get('seed');
      return {
        page: 'drill',
        kind: parts[1],
        level: level === 2 || level === 3 ? level : 1,
        ...(seed && /^\d{1,10}$/.test(seed) && Number(seed) <= 0xffffffff ? { seed: Number(seed) } : {}),
      };
    }
    case 'playground':
      return { page: 'workspace', projectId: undefined };
    case 'workspace':
      return { page: 'workspace', projectId: parts[1] && ID.test(parts[1]) ? parts[1] : undefined };
    default:
      // '', '#/', the old '#/home' and anything unknown: the problem list.
      return { page: 'problems' };
  }
}

export function href(r: Route): string {
  if (r.page === 'workspace') return r.projectId ? `#/workspace/${r.projectId}` : '#/playground';
  if (r.page === 'problem') return `#/problems/${r.slug}`;
  if (r.page === 'lab') return r.labId ? `#/lab/${r.labId}` : '#/learn';
  if (r.page === 'profile') return `#/u/${r.handle}`;
  if (r.page === 'contest') return `#/contests/${r.slug}`;
  if (r.page === 'contest-problem') return `#/contests/${r.slug}/${r.problem}`;
  if (r.page === 'drill') return `#/drills/${r.kind}?level=${r.level}${r.seed !== undefined ? `&seed=${r.seed}` : ''}`;
  return `#/${r.page}`;
}

export function navigate(r: Route, replace = false) {
  const h = href(r);
  if (replace) history.replaceState(null, '', h);
  else location.hash = h;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parseRoute(hash);
}
