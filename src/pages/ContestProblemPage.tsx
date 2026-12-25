// A contest problem in the workspace (phase 8). The same canvas, CLI and
// simulation as a practice problem, with the contest rules: no hints, no
// solution, no tutor, no Start over (your seed is fixed for the contest),
// and a clock. Submit goes to the server, which decides if time is up.

import { ReactFlowProvider } from '@xyflow/react';
import { useCallback, useEffect, useState } from 'react';
import { href, navigate } from '../app/router';
import { visibilityOf } from '../problems/spec';
import { POINTS_BY_DIFFICULTY } from '../contests/rules';
import { useAccountStore } from '../store/accountStore';
import { useContestStore } from '../store/contestStore';
import { useProblemStore } from '../store/problemStore';
import { useSimStore } from '../store/simStore';
import { useTopologyStore } from '../store/topologyStore';
import { Icon, Logo } from '../ui/icons';
import { ThemeToggle } from '../ui/TopNav';
import { Canvas } from '../ui/workspace/Canvas';
import { DeviceWindow } from '../ui/workspace/DeviceWindow';
import { Inspector } from '../ui/workspace/Inspector';
import { DevicePalette } from '../ui/workspace/LeftPanel';
import { PduModal } from '../ui/workspace/PduModal';
import { SimDock } from '../ui/workspace/SimDock';
import { clock, useServerNow } from './ContestsPage';
import { CHECKS, TestRow } from './ProblemPage';
import { summarize, summaryLine } from '../grading/summary';
import { DifficultyPill } from './ProblemsPage';
import { useWorkspaceShortcuts } from './WorkspacePage';
import { PhoneTabs, usePhoneView } from '../ui/workspace/PhoneTabs';

export function ContestProblemPage({ slug, problem }: { slug: string; problem: string }) {
  const variant = useContestStore((s) => s.variant);
  const error = useContestStore((s) => s.error);
  const [failed, setFailed] = useState(false);
  const [phoneView, setPhoneView] = usePhoneView(useContestStore((s) => s.report));

  useEffect(() => {
    let live = true;
    // A practice problem left open would keep autosaving into the workspace we are about to replace.
    useProblemStore.getState().close();
    void useAccountStore
      .getState()
      .load()
      .then(() => useContestStore.getState().open(slug, problem))
      .then((ok) => live && setFailed(!ok));
    return () => {
      live = false;
      useContestStore.getState().close();
    };
  }, [slug, problem]);

  const save = useCallback(() => {
    void useContestStore.getState().flush();
    useTopologyStore.getState().notify('Your network is saved automatically while your time runs', 'info');
  }, []);
  useWorkspaceShortcuts(save);

  if (failed || !variant || variant.slug !== problem) {
    return (
      <div className="page center-page">
        {failed ? (
          <>
            <p className="callout error">{error ?? 'This contest problem could not be opened.'}</p>
            <a className="btn" href={href({ page: 'contest', slug })}>
              Back to the contest
            </a>
          </>
        ) : (
          <p className="muted">Opening problem…</p>
        )}
      </div>
    );
  }
  return (
    <ReactFlowProvider>
      <div className={`workspace problem-mode phone-${phoneView}`}>
        <ContestTopBar slug={slug} />
        <PhoneTabs view={phoneView} onChange={setPhoneView} />
        <ContestPanel />
        <Canvas />
        <Inspector />
        <SimDock />
        <PduModal />
        <DeviceWindow />
      </div>
    </ReactFlowProvider>
  );
}

function ContestTopBar({ slug }: { slug: string }) {
  const v = useContestStore((s) => s.variant)!;
  const grading = useContestStore((s) => s.grading);
  const detail = useContestStore((s) => s.detail);
  const offset = useContestStore((s) => s.clockOffset);
  const now = useServerNow(offset);
  const mode = useSimStore((s) => s.mode);
  const setMode = useSimStore((s) => s.setMode);
  const canUndo = useTopologyStore((s) => s.past.length > 0);
  const canRedo = useTopologyStore((s) => s.future.length > 0);
  const endsAt = detail?.entry?.endsAt ?? 0;
  const open = !!detail?.entry?.open && endsAt > now;
  return (
    <header className="topbar">
      <a
        className="brand back-to-problems"
        href={href({ page: 'contest', slug })}
        onClick={(e) => {
          e.preventDefault();
          navigate({ page: 'contest', slug });
        }}
        title="Back to the contest"
        aria-label="Back to the contest"
      >
        <Icon.ChevronRight size={16} style={{ transform: 'rotate(180deg)' }} />
        <Logo size={26} />
      </a>
      <div className="problem-name">
        <b>{v.title}</b>
        <DifficultyPill d={v.difficulty} />
        <span className={`contest-clock ${open ? 'live' : ''}`}>{open ? `${clock(endsAt - now)} left` : 'Time is up'}</span>
      </div>
      <div className="topbar-group">
        <button className="icon-btn" onClick={() => useTopologyStore.getState().undo()} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon.Undo />
        </button>
        <button className="icon-btn" onClick={() => useTopologyStore.getState().redo()} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          <Icon.Redo />
        </button>
      </div>
      <span className="spacer" />
      <button className="btn sm" onClick={() => void useContestStore.getState().run()} disabled={!!grading} title="Run the visible tests. Free, and changes nothing.">
        <Icon.Play size={13} /> {grading === 'run' ? 'Running…' : 'Run'}
      </button>
      <button className="btn sm btn-primary" onClick={() => void useContestStore.getState().submit()} disabled={!!grading || !open} title="Grade every test on the server and count it on the board">
        <Icon.Check size={15} /> {grading === 'submit' ? 'Grading…' : 'Submit'}
      </button>
      <div className="mode-switch" role="radiogroup" aria-label="Mode">
        <button role="radio" aria-checked={mode === 'realtime'} className={mode === 'realtime' ? 'on' : ''} onClick={() => setMode('realtime')}>
          <Icon.Clock size={16} /> Realtime
        </button>
        <button role="radio" aria-checked={mode === 'simulation'} className={mode === 'simulation' ? 'on' : ''} onClick={() => setMode('simulation')}>
          <Icon.Play size={14} /> Simulation
        </button>
      </div>
      <ThemeToggle />
    </header>
  );
}

type Tab = 'statement' | 'tests' | 'devices';

function ContestPanel() {
  const v = useContestStore((s) => s.variant)!;
  const report = useContestStore((s) => s.report);
  const error = useContestStore((s) => s.error);
  const [tab, setTab] = useState<Tab>('statement');
  useEffect(() => {
    if (report) setTab('tests');
  }, [report]);
  const byId = new Map((report?.tests ?? []).map((t) => [t.id, t]));
  return (
    <aside className="left-panel problem-panel" aria-label="Problem">
      <div className="tabs" role="tablist">
        {(
          [
            ['statement', 'Problem'],
            ['tests', 'Tests'],
            ['devices', 'Devices'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      <div className="left-scroll problem-scroll">
        {tab === 'statement' && (
          <div className="statement">
            <h1>{v.title}</h1>
            <div className="statement-meta">
              <DifficultyPill d={v.difficulty} />
              <span className="pill">{v.topic}</span>
              <span className="pill">{POINTS_BY_DIFFICULTY[v.difficulty]} points</span>
              {v.seed !== undefined && <span className="pill" title="Your own variant: other entrants have different numbers">Randomized</span>}
            </div>
            {v.statement.split(/\n{2,}/).map((para, i) => (
              <p key={i}>{para}</p>
            ))}
            <h3>Requirements</h3>
            <ul className="requirements">
              {v.requirements.map((r) => (
                <li key={r.id}>
                  <span className="req-mark" />
                  {r.text}
                </li>
              ))}
            </ul>
            <p className="muted small">
              Contest rules: no hints, no solution and no tutor until your time is up. Run is free and checks the visible tests. Each Submit counts: your best score on a problem stands, and
              every submit before it adds penalty minutes.
            </p>
          </div>
        )}
        {tab === 'tests' && (
          <div className="tests-tab">
            {error && (
              <div className="callout error" role="alert">
                <Icon.Alert size={16} /> {error}
              </div>
            )}
            {report && (
              <p className="small">
                {report.scope === 'submit' ? 'Submitted' : 'Run'}: {summaryLine(summarize(report))}
              </p>
            )}
            <ol className="test-list">
              {v.tests.map((t) => {
                const shown = visibilityOf(t, v.difficulty, CHECKS) === 'shown';
                return <TestRow key={t.id} t={t} shown={shown} result={byId.get(t.id)} />;
              })}
            </ol>
          </div>
        )}
        {tab === 'devices' && (
          <>
            <p className="muted small">Drag a device onto the canvas if the problem needs one.</p>
            <DevicePalette query="" />
          </>
        )}
      </div>
    </aside>
  );
}
