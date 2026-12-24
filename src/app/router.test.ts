import { describe, expect, it } from 'vitest';
import { href, parseRoute } from './router';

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
    ['#/contests', { page: 'contests' }],
    ['#/contests/round-1', { page: 'contest', slug: 'round-1' }],
    ['#/contests/round-1/join-the-lan', { page: 'contest-problem', slug: 'round-1', problem: 'join-the-lan' }],
    ['#/contests/<x>', { page: 'contests' }],
    ['#/contests/round-1/<x>', { page: 'contest', slug: 'round-1' }],
  ])('%s', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route);
  });
  it('round-trips', () => {
    expect(parseRoute(href({ page: 'workspace', projectId: 'x1' }))).toEqual({ page: 'workspace', projectId: 'x1' });
    expect(href({ page: 'workspace' })).toBe('#/playground');
    expect(parseRoute(href({ page: 'problem', slug: 'static-routes' }))).toEqual({ page: 'problem', slug: 'static-routes' });
    expect(parseRoute(href({ page: 'drill', kind: 'mac-table', level: 2, seed: 7 }))).toEqual({ page: 'drill', kind: 'mac-table', level: 2, seed: 7 });
  });
});
