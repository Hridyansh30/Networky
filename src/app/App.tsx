import { lazy, Suspense, useEffect } from 'react';
import { ContestPage, ContestsPage } from '../pages/ContestsPage';
import { DrillSetPage, DrillsPage } from '../pages/DrillsPage';
import { contestBySlug } from '../contests';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { LearnPage } from '../pages/LearnPage';
import { UnitPage } from '../pages/UnitPage';
import { unitById } from '../quiz';
import { ProblemsPage } from '../pages/ProblemsPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ProjectsPage } from '../pages/ProjectsPage';
import { drillKind } from '../drills';
import { problemBySlug } from '../problems/catalog';
import { findListed, usePrivateProblems } from '../store/privateProblems';
import { EngineBanner } from '../ui/AccountMenu';
import { ConfirmHost } from '../ui/Confirm';
import { ImportBanner } from '../ui/ImportBanner';
import { IconDefs } from '../ui/icons';
import { Toast } from '../ui/Toast';
import { LabLink } from './LabLink';
import { useRoute, type Route } from './router';
import { applyTheme } from './theme';

// The pages with the canvas (React Flow) and the full workspace load on
// demand, so the problem list, the first page most visitors see, does not
// wait for them. Each is downloaded once, the first time it is opened.
const ProblemPage = lazy(() => import('../pages/ProblemPage').then((m) => ({ default: m.ProblemPage })));
const WorkspacePage = lazy(() => import('../pages/WorkspacePage').then((m) => ({ default: m.WorkspacePage })));
const ContestProblemPage = lazy(() => import('../pages/ContestProblemPage').then((m) => ({ default: m.ContestProblemPage })));

function title(route: Route): string {
  switch (route.page) {
    case 'problems':
      return 'Problems · Networky';
    case 'problem':
      return `${findListed(route.slug)?.title ?? 'Problem'} · Networky`;
    case 'projects':
      return 'Projects · Networky';
    case 'learn':
      return 'Learn · Networky';
    case 'leaderboard':
      return 'Leaderboard · Networky';
    case 'workspace':
      return 'Playground · Networky';
    case 'lab':
      return 'Opening lab · Networky';
    case 'profile':
      return `@${route.handle} · Networky`;
    case 'drills':
      return 'Drills · Networky';
    case 'unit':
      return `Unit ${route.unit}: ${unitById(route.unit)?.title ?? ''} · Networky`;
    case 'drill':
      return `${drillKind(route.kind)?.title ?? 'Drill'} · Networky`;
    case 'contests':
      return 'Contests · Networky';
    case 'contest':
      return `${contestBySlug(route.slug)?.title ?? 'Contest'} · Networky`;
    case 'contest-problem':
      return `${problemBySlug(route.problem)?.title ?? 'Problem'} · ${contestBySlug(route.slug)?.title ?? 'Contest'} · Networky`;
  }
}

export function App() {
  const route = useRoute();
  usePrivateProblems((s) => s.summaries); // a private problem's title arrives with the list
  useEffect(applyTheme, []);
  const t = title(route);
  useEffect(() => {
    document.title = t;
  }, [t]);

  return (
    <>
      <IconDefs />
      {route.page === 'problems' && <ProblemsPage />}
      <Suspense fallback={<p className="page-loading muted">Loading…</p>}>
        {route.page === 'problem' && <ProblemPage key={route.slug} slug={route.slug} />}
        {route.page === 'contest-problem' && <ContestProblemPage key={`${route.slug}/${route.problem}`} slug={route.slug} problem={route.problem} />}
        {route.page === 'workspace' && <WorkspacePage projectId={route.projectId} />}
      </Suspense>
      {route.page === 'projects' && <ProjectsPage />}
      {route.page === 'learn' && <LearnPage />}
      {route.page === 'leaderboard' && <LeaderboardPage />}
      {route.page === 'profile' && <ProfilePage key={route.handle} handle={route.handle} />}
      {route.page === 'drills' && <DrillsPage />}
      {route.page === 'unit' && <UnitPage key={route.unit} unit={route.unit} />}
      {route.page === 'drill' && <DrillSetPage key={`${route.kind}:${route.level}:${route.seed ?? ''}`} kind={route.kind} level={route.level} seed={route.seed} />}
      {route.page === 'contests' && <ContestsPage />}
      {route.page === 'contest' && <ContestPage key={route.slug} slug={route.slug} />}
      {route.page === 'lab' && <LabLink labId={route.labId} />}
      <ImportBanner />
      <EngineBanner />
      <Toast />
      <ConfirmHost />
    </>
  );
}
