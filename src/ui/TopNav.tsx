import { useEffect } from 'react';
import { href, useRoute, type Route } from '../app/router';
import { useTheme } from '../app/theme';
import { useAllProblems } from '../store/privateProblems';
import { learnerStats } from '../problems/stats';
import { useAccountStore } from '../store/accountStore';
import { useProblemStore } from '../store/problemStore';
import { tracksProgress } from '../store/signInToSubmit';
import { AccountMenu } from './AccountMenu';
import { Icon, Logo } from './icons';

const LINKS: readonly [Route, string, (typeof Icon)[keyof typeof Icon], Route['page'][]][] = [
  [{ page: 'problems' }, 'Problems', Icon.Code, ['problems', 'problem']],
  [{ page: 'learn' }, 'Learn', Icon.Book, ['learn']],
  [{ page: 'drills' }, 'Drills', Icon.Zap, ['drills', 'drill']],
  [{ page: 'workspace' }, 'Playground', Icon.Play, ['workspace']],
  [{ page: 'projects' }, 'Projects', Icon.Folder, ['projects']],
  [{ page: 'leaderboard' }, 'Leaderboard', Icon.Bars, ['leaderboard']],
  [{ page: 'contests' }, 'Contests', Icon.Clock, ['contests', 'contest', 'contest-problem']],
];

/** Pages that exist only where a server does (not in a static preview). */
const SERVER_ONLY: readonly Route['page'][] = ['leaderboard', 'contests'];

/** Header of every page except the workspace. */
export function TopNav() {
  const route = useRoute();
  const server = useAccountStore((s) => s.status === 'guest' || s.status === 'signed-in');
  return (
    <header className="topnav">
      <a className="brand" href={href({ page: 'problems' })}>
        <Logo />
        <span>Networky</span>
      </a>
      <nav aria-label="Main">
        {LINKS.filter(([to]) => server || !SERVER_ONLY.includes(to.page)).map(([to, label, I, pages]) => {
          const active = pages.includes(route.page);
          return (
            <a key={label} href={href(to)} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} aria-label={label} title={label}>
              <I size={17} />
              <span className="nav-label">{label}</span>
            </a>
          );
        })}
      </nav>
      <div className="topnav-end">
        <XpBar />
        <ThemeToggle />
        <AccountMenu />
      </div>
    </header>
  );
}

/**
 * Loads saved progress once for whichever page needs it: the account's from
 * the server when signed in, otherwise this browser's.
 */
export function useProgress() {
  const all = useProblemStore((s) => s.progress);
  const loaded = useProblemStore((s) => s.loaded);
  // No records before an account (where accounts exist): a guest sees no
  // solves, XP or statuses, even from this browser. See signInToSubmit.ts.
  const tracked = useAccountStore((s) => tracksProgress(s.status));
  const progress = tracked ? all : NO_PROGRESS;
  useEffect(() => {
    void useAccountStore
      .getState()
      .load()
      .then(() => {
        if (!useProblemStore.getState().loaded) return useProblemStore.getState().loadAll();
      });
  }, []);
  return { progress, loaded, tracked };
}

const NO_PROGRESS: Record<string, never> = {};

/**
 * Level and XP. Signed in, the problem rows come from the server, so this is
 * the server's XP (same formula as server/judge.ts, checked by a test); as a
 * guest it is this browser's, motivation rather than a ranking.
 */
export function XpBar() {
  const { progress, tracked } = useProgress();
  const remote = useProblemStore((s) => s.remote);
  const { xp, level } = learnerStats(progress, useAllProblems());
  if (!tracked) return null;
  return (
    <div className="xp" title={`${xp} XP in total. Earned by solving problems: easy 10, medium 20, hard 40, less for hints used. ${remote ? 'Saved to your account.' : 'Saved in this browser.'}`}>
      <span className="xp-level">Lv. {level.level}</span>
      <span className="xp-track" role="progressbar" aria-label={`Level ${level.level} progress`} aria-valuemin={0} aria-valuemax={level.span} aria-valuenow={level.into}>
        <span style={{ width: `${(100 * level.into) / level.span}%` }} />
      </span>
      <span className="xp-count">
        {level.into} / {level.span} XP
      </span>
    </div>
  );
}

export function ThemeToggle() {
  const [theme, toggle] = useTheme();
  return (
    <button className="icon-btn" onClick={toggle} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label="Toggle colour theme">
      {theme === 'dark' ? <Icon.Sun /> : <Icon.Moon />}
    </button>
  );
}
