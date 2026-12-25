// A tiny router on real paths (the History API), so every problem has an
// address Google can index (it ignores everything after '#'):
//   /                      the problem list (the default page, like LeetCode's problem set)
//   /problems              the problem list (/home, an old link, lands here too)
//   /problems/<slug>       one problem, in the workspace
//   /learn                 tracks and labs
//   /playground            the free workspace (/workspace still works: old links)
//   /workspace/<projectId> a saved project
//   /projects              saved projects
//   /lab/<labId>           a deep link that opens a sample lab (see app/LabLink.tsx)
//   /u/<handle>            a learner's profile (public half; the owner also sees the private half)
//   /drills                the drill picker
//   /drills/<kind>?level=2[&seed=N]  one drill set (a seed replays that exact set)
//   /contests              the contest list (phase 8)
//   /contests/<slug>       one contest: start, problems, board
//   /contests/<slug>/<problem>  a contest problem, in the workspace
//
// Old hash links (/#/problems/x, shared before the switch) keep working:
// upgradeHashLink() rewrites them to the path once, at start.
// The host must answer every path with index.html (Cloudflare Pages does
// this by itself when the site has no top-level 404.html), and problem
// pages get their own prerendered HTML (scripts/prerender.mjs).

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
  | { page: 'unit'; unit: number }
  | { page: 'contests' }
  | { page: 'contest'; slug: string }
  | { page: 'contest-problem'; slug: string; problem: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

const KIND = /^[a-z0-9][a-z0-9-]{0,40}$/;
const HANDLE = /^[A-Za-z0-9-]{1,39}$/;

/** Parses a path with its query ('/problems/x?y'); an old '#/...' hash is read the same way. */
export function parseRoute(where: string): Route {
  const [path, query = ''] = where.replace(/^#/, '').replace(/^\/+/, '').split('?');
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
    case 'units':
      return parts[1] && /^[1-6]$/.test(parts[1]) ? { page: 'unit', unit: Number(parts[1]) } : { page: 'learn' };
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
  if (r.page === 'workspace') return r.projectId ? `/workspace/${r.projectId}` : '/playground';
  if (r.page === 'problem') return `/problems/${r.slug}`;
  if (r.page === 'lab') return r.labId ? `/lab/${r.labId}` : '/learn';
  if (r.page === 'profile') return `/u/${r.handle}`;
  if (r.page === 'unit') return `/units/${r.unit}`;
  if (r.page === 'contest') return `/contests/${r.slug}`;
  if (r.page === 'contest-problem') return `/contests/${r.slug}/${r.problem}`;
  if (r.page === 'drill') return `/drills/${r.kind}?level=${r.level}${r.seed !== undefined ? `&seed=${r.seed}` : ''}`;
  return `/${r.page}`;
}

const CHANGE = 'networky:route';

/** Goes to a path inside the app without reloading the page. */
export function go(path: string, replace = false) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  window.dispatchEvent(new Event(CHANGE));
}

export function navigate(r: Route, replace = false) {
  go(href(r), replace);
}

/** The current path and query, which is what parseRoute reads. */
export const currentLocation = () => location.pathname + location.search;

/**
 * An old '#/...' link becomes its path: '/#/problems/x' -> '/problems/x'.
 * Runs once at start, before the first render. Returns true if it changed.
 */
export function upgradeHashLink(): boolean {
  const h = location.hash;
  if (!h.startsWith('#/')) return false;
  history.replaceState(null, '', h.slice(1) || '/');
  return true;
}

/** Paths the app must not take over: the server, and the landing page (a separate page). */
const NOT_THE_APP = /^\/(api|welcome)(\/|$)/;

/**
 * Makes plain <a href="/problems/x"> links move inside the app instead of
 * reloading it. Leaves alone anything a browser should handle itself:
 * modifier clicks (new tab), other sites, downloads, target=_blank, and
 * same-page '#' anchors.
 */
export function interceptLinks(root: Document = document) {
  root.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a');
    if (!a || !a.href || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || NOT_THE_APP.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // an anchor on this page
    e.preventDefault();
    if (url.pathname + url.search !== currentLocation()) go(url.pathname + url.search);
  });
}

const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb);
  window.addEventListener(CHANGE, cb);
  return () => {
    window.removeEventListener('popstate', cb);
    window.removeEventListener(CHANGE, cb);
  };
};

export function useRoute(): Route {
  const where = useSyncExternalStore(subscribe, currentLocation);
  return parseRoute(where);
}
