// Contests (phase 8): the list, one contest (start, problems, board).
//
// Everything here reads the server; without one, the page says so and shows
// nothing invented. Times are shown in the visitor's own time zone; the
// countdown follows the server's clock (see useServerNow).

import { useEffect, useState } from 'react';
import { href } from '../app/router';
import { api, ApiError } from '../api/client';
import { useApi } from '../api/useApi';
import type { ContestBoardRow, ContestDetail, ContestSummary } from '../api/types';
import { PENALTY_PER_FAIL } from '../contests/rules';
import { useAccountStore } from '../store/accountStore';
import { useContestStore } from '../store/contestStore';
import { Icon } from '../ui/icons';
import { TopNav } from '../ui/TopNav';
import { DifficultyPill } from './ProblemsPage';

/** Now, on the server's clock: Date.now() plus the offset measured when the contest was read. */
export function useServerNow(offset: number, tickMs = 1000): number {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), tickMs);
    return () => clearInterval(t);
  }, [offset, tickMs]);
  return now;
}

/** 1:05:09, or 4:09 under an hour. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

const PHASE_LABEL = { upcoming: 'Upcoming', live: 'Live now', ended: 'Ended: virtual entry open' } as const;

export function ContestsPage() {
  const list = useApi<{ contests: ContestSummary[] }>('/contests');
  return (
    <div className="page">
      <TopNav />
      <main className="board-layout">
        <header className="board-head">
          <div>
            <p className="eyebrow">Timed rounds</p>
            <h1>Contests</h1>
            <p className="muted">
              A few problems against the clock, graded on the server. After a contest ends you can still enter it as a virtual contest: you get the full time from when you press Start, and
              you appear on the same board, marked virtual.
            </p>
          </div>
        </header>
        {list.state === 'off' && <p className="muted pad">Contests need the Networky server, and this copy has none.</p>}
        {list.state === 'loading' && <p className="muted pad">Loading…</p>}
        {list.state === 'error' && <p className="callout error">{list.message}</p>}
        {list.state === 'ok' && (
          <div className="contest-list">
            {list.data.contests.map((c) => (
              <a key={c.slug} className={`contest-card ${c.phase}`} href={href({ page: 'contest', slug: c.slug })}>
                <div className="contest-card-head">
                  <span className={`pill contest-phase ${c.phase}`}>{PHASE_LABEL[c.phase]}</span>
                  {c.entered && <span className="pill">Entered</span>}
                </div>
                <h3>{c.title}</h3>
                <p className="muted small">{c.description}</p>
                <p className="small">
                  {when(c.startsAt)} · {c.durationMinutes} min · {c.problemCount} problems · {c.entrants} {c.entrants === 1 ? 'entrant' : 'entrants'}
                </p>
              </a>
            ))}
            {!list.data.contests.length && <p className="muted pad">No contests yet.</p>}
          </div>
        )}
      </main>
    </div>
  );
}

export function ContestPage({ slug }: { slug: string }) {
  const status = useAccountStore((s) => s.status);
  const detail = useContestStore((s) => s.detail);
  const offset = useContestStore((s) => s.clockOffset);
  const loadError = useContestStore((s) => s.error);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const now = useServerNow(offset);

  useEffect(() => {
    void useAccountStore
      .getState()
      .load()
      .then(() => {
        if (useAccountStore.getState().status !== 'unavailable') return useContestStore.getState().load(slug);
      });
  }, [slug, status]);

  const d = detail?.contest.slug === slug ? detail : null;
  // The page was open across the start: read the problem list once it begins.
  const startsAt = d ? Date.parse(d.contest.startsAt) : 0;
  useEffect(() => {
    if (!d || d.contest.phase !== 'upcoming') return;
    const t = setTimeout(() => void useContestStore.getState().load(slug), Math.max(0, startsAt - now) + 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.contest.phase, startsAt, slug]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      await api('POST', `/contests/${slug}/start`, {});
      await useContestStore.getState().load(slug);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  };

  if (status === 'unavailable')
    return (
      <div className="page">
        <TopNav />
        <main className="board-layout">
          <p className="muted pad">Contests need the Networky server, and this copy has none.</p>
        </main>
      </div>
    );

  return (
    <div className="page">
      <TopNav />
      <main className="board-layout">
        <a className="muted small" href={href({ page: 'contests' })}>
          ← All contests
        </a>
        {!d && !loadError && <p className="muted pad">Loading…</p>}
        {!d && loadError && <p className="callout error">{loadError}</p>}
        {d && (
          <>
            <header className="board-head">
              <div>
                <p className="eyebrow">{PHASE_LABEL[d.contest.phase]}</p>
                <h1>{d.contest.title}</h1>
                <p className="muted">{d.contest.description}</p>
                <p className="small">
                  {when(d.contest.startsAt)} · {d.contest.durationMinutes} minutes · {d.contest.problemCount} problems
                </p>
              </div>
              <ContestClock d={d} now={now} />
            </header>

            {error && <p className="callout error">{error}</p>}
            {!d.entry && d.contest.phase !== 'upcoming' && (
              <div className="contest-start">
                {status === 'signed-in' ? (
                  <>
                    <p>
                      {d.contest.phase === 'live'
                        ? 'The contest is running. Your time ends with the contest, so starting late leaves you less of it.'
                        : `This contest has ended. Start a virtual entry: you get the full ${d.contest.durationMinutes} minutes from now, and you go on the same board, marked virtual.`}{' '}
                      Hints, solutions and the tutor are off for these problems until your time is up.
                    </p>
                    <button className="btn btn-primary" onClick={() => void start()} disabled={starting}>
                      <Icon.Play size={14} /> {d.contest.phase === 'live' ? 'Start the contest' : 'Start a virtual entry'}
                    </button>
                  </>
                ) : (
                  <p className="muted">Sign in to enter. The board below is open to everyone.</p>
                )}
              </div>
            )}

            {d.contest.problems && (d.entry || d.contest.phase === 'ended') && <ContestProblems slug={slug} d={d} />}
            {d.contest.phase === 'upcoming' && <p className="muted">The problems are shown when the contest starts.</p>}
            {d.contest.phase !== 'upcoming' && <ContestBoard slug={slug} version={boardVersion(d)} />}
          </>
        )}
      </main>
    </div>
  );
}

function ContestClock({ d, now }: { d: ContestDetail; now: number }) {
  if (d.contest.phase === 'upcoming') return <div className="contest-clock">Starts in {clock(Date.parse(d.contest.startsAt) - now)}</div>;
  if (d.entry?.open && d.entry.endsAt > now) return <div className="contest-clock live">{clock(d.entry.endsAt - now)} left</div>;
  if (d.entry) return <div className="contest-clock">Your time is up</div>;
  return null;
}

function ContestProblems({ slug, d }: { slug: string; d: ContestDetail }) {
  const mine = new Map((d.mine ?? []).map((m) => [m.slug, m]));
  const canOpen = !!d.entry;
  return (
    <div className="problem-table-wrap">
      <table className="problem-table">
        <thead>
          <tr>
            <th>Problem</th>
            <th>Difficulty</th>
            <th className="num">Points</th>
            {d.entry && <th className="num">Your best</th>}
          </tr>
        </thead>
        <tbody>
          {d.contest.problems!.map((p) => {
            const m = mine.get(p.slug);
            return (
              <tr key={p.slug}>
                <td>
                  {canOpen ? (
                    <a href={href({ page: 'contest-problem', slug, problem: p.slug })}>{p.title}</a>
                  ) : (
                    p.title
                  )}
                </td>
                <td>
                  <DifficultyPill d={p.difficulty} />
                </td>
                <td className="num">{p.points}</td>
                {d.entry && <td className="num">{m && m.submits ? `${Math.round(m.best * p.points)} / ${p.points}` : '–'}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The board is cached for 30 s (one read for many visitors). Your own entry
 * and submits change this key, so after you act you see a fresh board
 * instead of the copy your browser kept from before.
 */
const boardVersion = (d: ContestDetail) => `${d.entry ? 1 : 0}.${(d.mine ?? []).reduce((n, m) => n + m.submits, 0)}`;

export function ContestBoard({ slug, version = '0' }: { slug: string; version?: string }) {
  const board = useApi<{ rows: ContestBoardRow[] }>(`/contests/${slug}/board?v=${version}`);
  const me = useAccountStore((s) => s.me);
  if (board.state === 'loading') return <p className="muted pad">Loading the board…</p>;
  if (board.state === 'error') return <p className="callout error">{board.message}</p>;
  if (board.state !== 'ok') return null;
  const rows = board.data.rows;
  return (
    <section className="contest-board">
      <h2>Board</h2>
      <p className="muted small">
        Points first, then penalty: minutes from each entrant's own start to their best submit on a problem, plus {PENALTY_PER_FAIL} minutes for every submit before it. Refreshes every 30 seconds
        at most.
      </p>
      <div className="problem-table-wrap">
        <table className="problem-table board-table">
          <thead>
            <tr>
              <th className="num">Rank</th>
              <th>Learner</th>
              <th className="num">Points</th>
              <th className="num">Penalty</th>
              {rows[0]?.problems.map((p, i) => (
                <th key={p.slug} className="num" title={p.slug}>
                  P{i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={r.handle && me?.user?.handle === r.handle ? 'is-you' : ''}>
                <td className="num">{r.rank}</td>
                <td>
                  {r.handle ? <a href={href({ page: 'profile', handle: r.handle })}>{r.displayName}</a> : <span className="muted">{r.displayName}</span>}
                  {r.virtual && <span className="pill small-pill">virtual</span>}
                  {r.sameNetworkAsAnother && (
                    <span className="pill small-pill warn" title="Another entrant submitted an identical passing network on a problem. Not a verdict: small problems can have one obvious fix.">
                      same network
                    </span>
                  )}
                </td>
                <td className="num">{r.points}</td>
                <td className="num">{r.penalty}</td>
                {r.problems.map((p) => (
                  <td key={p.slug} className="num" title={p.minutes === null ? 'No score yet' : `Best at minute ${p.minutes}, ${p.failedBefore} submit(s) before it`}>
                    {p.minutes === null ? '–' : p.points}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="muted pad">Nobody has entered yet.</p>}
      </div>
    </section>
  );
}
