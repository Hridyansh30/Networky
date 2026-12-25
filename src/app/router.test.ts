// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { href, interceptLinks, parseRoute, upgradeHashLink } from './router';

describe('router', () => {
  it.each([
    ['', { page: 'problems' }],
    ['#/', { page: 'problems' }],
    ['#/home', { page: 'problems' }],
    ['#/projects', { page: 'projects' }],
    ['#/learn', { page: 'learn' }],
    ['#/workspace', { page: 'workspace', projectId: undefined }],
    ['#/workspace/abc_123', { page: 'workspace', projectId: 'abc_123' }],
    ['#/workspace/<script>', { page: 'workspace', projectId: undefined }],
    ['#/playground', { page: 'workspace', projectId: undefined }],
    ['#/problems', { page: 'problems' }],
    ['#/problems/first-ping', { page: 'problem', slug: 'first-ping' }],
    ['#/problems/Bad_Slug', { page: 'problems' }],
    ['#/problems/../x', { page: 'problems' }],
    ['#/nonsense', { page: 'problems' }],
    ['#/drills', { page: 'drills' }],
    ['#/u/ada-l', { page: 'profile', handle: 'ada-l' }],
    ['#/u/<script>', { page: 'problems' }],
    ['#/u/', { page: 'problems' }],
    ['#/drills/subnet-range', { page: 'drill', kind: 'subnet-range', level: 1 }],
    ['#/drills/subnet-range?level=3&seed=81723', { page: 'drill', kind: 'subnet-range', level: 3, seed: 81723 }],
    ['#/drills/subnet-range?level=9&seed=-1', { page: 'drill', kind: 'subnet-range', level: 1 }],
    ['#/drills/subnet-range?seed=99999999999', { page: 'drill', kind: 'subnet-range', level: 1 }],
    ['#/drills/<b>', { page: 'drills' }],
    ['#/units/3', { page: 'unit', unit: 3 }],
    ['/units/7', { page: 'learn' }],
    ['/units/1x', { page: 'learn' }],
    ['#/contests', { page: 'contests' }],
    ['#/contests/round-1', { page: 'contest', slug: 'round-1' }],
    ['#/contests/round-1/join-the-lan', { page: 'contest-problem', slug: 'round-1', problem: 'join-the-lan' }],
    ['#/contests/<x>', { page: 'contests' }],
    ['#/contests/round-1/<x>', { page: 'contest', slug: 'round-1' }],
  ])('%s', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });
  it('reads paths, and old hash links the same way', () => {
    expect(parseRoute('/problems/first-ping')).toEqual({ page: 'problem', slug: 'first-ping' });
    expect(parseRoute('/')).toEqual({ page: 'problems' });
    expect(parseRoute('/drills/subnet-range?level=2')).toEqual({ page: 'drill', kind: 'subnet-range', level: 2 });
  });
  it('round-trips', () => {
    expect(parseRoute(href({ page: 'workspace', projectId: 'x1' }))).toEqual({ page: 'workspace', projectId: 'x1' });
    expect(href({ page: 'workspace' })).toBe('/playground');
    expect(href({ page: 'problem', slug: 'static-routes' })).toBe('/problems/static-routes');
    expect(parseRoute(href({ page: 'problem', slug: 'static-routes' }))).toEqual({ page: 'problem', slug: 'static-routes' });
    expect(parseRoute(href({ page: 'drill', kind: 'mac-table', level: 2, seed: 7 }))).toEqual({ page: 'drill', kind: 'mac-table', level: 2, seed: 7 });
  });
});

describe('old hash links and in-app links', () => {
  it('turns an old /#/... link into its path, once', () => {
    history.replaceState(null, '', '/#/problems/first-ping?x=1');
    expect(upgradeHashLink()).toBe(true);
    expect(location.pathname + location.search + location.hash).toBe('/problems/first-ping?x=1');
    expect(upgradeHashLink()).toBe(false);
  });

  it('moves inside the app on a plain click, and leaves other clicks to the browser', () => {
    history.replaceState(null, '', '/problems');
    const doc = document.implementation.createHTMLDocument('t');
    interceptLinks(doc);
    const link = (href: string, attrs: Record<string, string> = {}) => {
      const a = doc.createElement('a');
      a.href = new URL(href, location.href).href;
      for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v);
      doc.body.append(a);
      return a;
    };
    const click = (a: HTMLAnchorElement, init: MouseEventInit = {}) => !a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }));
    expect(click(link('/learn'))).toBe(true);
    expect(location.pathname).toBe('/learn');
    expect(click(link('/problems'), { metaKey: true })).toBe(false); // new tab
    expect(click(link('/problems', { target: '_blank' }))).toBe(false);
    expect(click(link('/api/v1/me/export'))).toBe(false); // a download from the server
    expect(click(link('/welcome/'))).toBe(false); // the landing page is its own page
    expect(click(link('https://github.com/x'))).toBe(false);
    expect(location.pathname).toBe('/learn');
  });
});
