// The course units (src/quiz/units.ts): an overview card per unit on the
// Learn page, and /units/<n> with the unit's practice and its timed test.
// The answer key never reaches this page: verdicts come from the server.

import { useEffect, useState } from 'react';
import { href } from '../app/router';
import { drillKind } from '../drills';
import { unitById, UNITS } from '../quiz';
import { accountsRequired } from '../store/signInToSubmit';
import { useAccountStore } from '../store/accountStore';
import { findListed } from '../store/privateProblems';
import { useQuizStore, type MyUnit, type QuizResult, type QuizSetView } from '../store/quizStore';
import { Icon } from '../ui/icons';
import { SignInCard } from '../ui/SignInCard';
import { TopNav } from '../ui/TopNav';
import { ChoiceForm, FieldsForm } from './DrillsPage';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pct = (c: number, t: number) => `${Math.round((100 * c) / Math.max(1, t))}%`;

/** The six units, for the Learn page. */
export function UnitsSection() {
  const units = useQuizStore((s) => s.units);
  const mine = useQuizStore((s) => s.mine);
  const signedIn = useAccountStore((s) => s.status === 'signed-in');
  useEffect(() => {
    void useQuizStore.getState().loadUnits();
  }, []);
  useEffect(() => {
    if (signedIn) void useQuizStore.getState().loadMine();
  }, [signedIn]);
  return (
    <section className="units" aria-label="Course units">
      {UNITS.map((u) => {
        const info = units?.units.find((x) => x.id === u.id);
        const me = signedIn ? mine?.find((m) => m.id === u.id) : undefined;
        return (
          <article key={u.id} className="card unit-card">
            <div className="card-body">
              <span className="track-stage">Unit {u.id}</span>
              <h3>
                <a href={href({ page: 'unit', unit: u.id })}>{u.title}</a>
              </h3>
              <p className="muted small">{u.covers.join(' · ')}</p>
              <p className="small">
                {info ? plural(info.mcqs + (info.testMcqs ?? 0), 'question') : '…'}
                {u.drills.length > 0 && ` · ${plural(u.drills.length, 'drill')}`}
                {` · ${plural(u.problems.length, 'problem')}`}
                {me?.record && <span className="muted"> · test {pct(me.record.correct, me.record.total)}</span>}
              </p>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function Overview({ unit, me }: { unit: number; me: MyUnit | undefined }) {
  const u = unitById(unit)!;
  const info = useQuizStore((s) => s.units?.units.find((x) => x.id === unit));
  const setup = useQuizStore((s) => s.units);
  const busy = useQuizStore((s) => s.busy);
  const locked = useAccountStore((s) => accountsRequired(s.status, s.meta));
  const noServer = useAccountStore((s) => s.status === 'unavailable');
  const empty = info !== undefined && info.mcqs + (info.testMcqs ?? 0) === 0 && info.numericals.length === 0;
  return (
    <>
      <section className="card">
        <div className="card-body">
          <h2>What this unit covers</h2>
          <ul className="unit-covers">
            {u.covers.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </section>
      {noServer && <p className="callout info">Practice and tests are checked on the Networky server, which this copy cannot reach. The drills and problems below still work.</p>}
      {locked && <SignInCard title="Sign in to practise this unit" text="Practice and unit tests keep your answers and scores on your account, and the answers are checked on the server." />}
      {!locked && !noServer && (
        <div className="unit-modes">
          <section className="card">
            <div className="card-body">
              <h2>Practice</h2>
              <p className="muted small">
                {setup ? `${setup.practice.mcq} questions and ${setup.practice.numericals} numericals, ` : ''}untimed. Each answer is checked and explained at once; your first answer counts.
              </p>
              {me && me.practice.answered > 0 && (
                <p className="small">
                  {pct(me.practice.correct, me.practice.answered)} right over {me.practice.sets} {me.practice.sets === 1 ? 'set' : 'sets'}
                </p>
              )}
            </div>
            <div className="card-actions">
              <button className="btn btn-primary sm" disabled={busy || empty} onClick={() => void useQuizStore.getState().start(unit, 'practice')}>
                Start practice <Icon.ArrowRight size={14} />
              </button>
            </div>
          </section>
          <section className="card">
            <div className="card-body">
              <h2>Unit test</h2>
              <p className="muted small">
                {setup ? `${setup.test.mcq} questions and ${setup.test.numericals} numericals in ${setup.test.minutes} minutes. ` : ''}Answer everything, then submit: nothing is checked until you do, and answers can be changed until time is up. Test questions never appear in practice, so practising first gives nothing away.
              </p>
              {me?.record ? (
                <p className="small">
                  Your score: {me.record.correct}/{me.record.total} ({pct(me.record.correct, me.record.total)}), {me.record.xp} XP. Retakes are for practice and do not change it.
                  {me.tests.some((t) => !t.counted) && <span className="muted"> Retakes: {me.tests.filter((t) => !t.counted).map((t) => `${t.correct}/${t.total}`).join(', ')}</span>}
                </p>
              ) : (
                <p className="small callout info">Your first test is the one that counts: its score is your record and it earns {setup ? `${setup.test.xpPerCorrect} XP per right answer` : 'XP'}. Starting it counts, so start when you are ready.</p>
              )}
            </div>
            <div className="card-actions">
              <button className="btn btn-primary sm" disabled={busy || empty} onClick={() => void useQuizStore.getState().start(unit, 'test')}>
                Start the test <Icon.ArrowRight size={14} />
              </button>
            </div>
          </section>
        </div>
      )}
      {empty && <p className="muted">This unit has no questions yet.</p>}
      {me && me.open.length > 0 && (
        <p className="small">
          Unfinished:{' '}
          {me.open.map((o) => (
            <button key={o.id} className="btn sm" onClick={() => void useQuizStore.getState().resume(o.id)}>
              Resume {o.mode === 'test' ? 'test' : 'practice'}
            </button>
          ))}
        </p>
      )}
      <section className="card">
        <div className="card-body">
          <h2>Practise it hands-on</h2>
          {u.drills.length > 0 && (
            <p className="small">
              Drills:{' '}
              {u.drills.map((k, i) => (
                <span key={k}>
                  {i > 0 && ', '}
                  <a href={href({ page: 'drill', kind: k, level: 1 })}>{drillKind(k)?.title ?? k}</a>
                </span>
              ))}
            </p>
          )}
          <ul className="unit-problems">
            {u.problems
              .map((slug) => findListed(slug))
              .filter((p) => !!p)
              .map((p) => (
                <li key={p.slug}>
                  <a href={href({ page: 'problem', slug: p.slug })}>{p.title}</a>
                </li>
              ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function Verdict({ r }: { r: QuizResult }) {
  if ('withdrawn' in r) return <p className="muted small">This question was withdrawn and counts as right.</p>;
  return (
    <div className={`callout ${r.correct ? 'success' : 'info'}`}>
      <b>{r.correct ? 'Right.' : 'Not quite.'}</b>
      <ol className="drill-explain">
        {r.explanation.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
    </div>
  );
}

function Question({ s, i, onAnswer, submitLabel }: { s: QuizSetView; i: number; onAnswer(a: Record<string, string>): void; submitLabel: string }) {
  const q = s.questions[i];
  const r = s.results[i];
  const check = r && !('withdrawn' in r) ? r.check : null;
  const source = q.source !== 'mcq' && q.source !== 'withdrawn' ? drillKind(q.source)?.title : null;
  return (
    <section className="card drill-question" aria-label={`Question ${i + 1}`}>
      <div className="card-body">
        <p className="eyebrow">
          Question {i + 1} of {s.total}
          {source && ` · Numerical: ${source}`}
        </p>
        <p className="drill-prompt">{q.prompt}</p>
        {q.type === 'fields' ? (
          <FieldsForm key={`${s.id}:${i}`} q={q} result={check} answer={s.answers[i]} submitLabel={submitLabel} onSubmit={onAnswer} />
        ) : (
          <ChoiceForm q={q} result={check} answer={s.answers[i]} onSubmit={onAnswer} />
        )}
        {r && <Verdict r={r} />}
      </div>
    </section>
  );
}

function Countdown({ deadline, skew, onZero }: { deadline: number; skew: number; onZero(): void }) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(t);
  }, [skew]);
  const left = Math.max(0, deadline - now);
  useEffect(() => {
    if (left === 0) onZero();
  }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = Math.floor(left / 60000);
  const sec = Math.floor((left % 60000) / 1000);
  return (
    <span className={`chip ${left < 60000 ? 'warn' : ''}`} role="timer" aria-live={left < 60000 ? 'polite' : 'off'}>
      {m}:{String(sec).padStart(2, '0')} left
    </span>
  );
}

function Runner({ s }: { s: QuizSetView }) {
  const st = useQuizStore();
  const answered = s.answers.filter(Boolean).length;
  if (s.finished)
    return (
      <>
        <section className="card">
          <div className="card-body">
            <h2>
              {s.correct} of {s.total} right ({pct(s.correct ?? 0, s.total)})
            </h2>
            <p className="muted small">
              {s.mode === 'test'
                ? `${s.counted ? `Your first test: this is your score for the unit, +${s.xp ?? 0} XP.` : 'A retake: scored for practice, your first score and XP stay as they were.'} Every answer is explained below; unanswered questions count as wrong.`
                : 'Practice set finished.'}
            </p>
          </div>
          <div className="card-actions">
            <button className="btn btn-primary sm" onClick={() => st.quit()}>
              Back to the unit
            </button>
          </div>
        </section>
        {s.mode === 'test' && s.questions.map((_, i) => <Question key={i} s={s} i={i} submitLabel="Save" onAnswer={() => undefined} />)}
      </>
    );
  if (s.mode === 'practice') {
    const i = st.current;
    const r = s.results[i];
    return (
      <>
        <ol className="drill-dots" aria-label="Progress">
          {s.results.map((x, k) => (
            <li key={k} className={x ? (x.correct ? 'right' : 'wrong') : k === i ? 'now' : ''} aria-label={`Question ${k + 1}${x ? (x.correct ? ': right' : ': wrong') : ''}`} />
          ))}
        </ol>
        <Question s={s} i={i} submitLabel="Check" onAnswer={(a) => void st.answer(i, a)} />
        {r && (
          <div className="unit-next">
            {i + 1 < s.total ? (
              <button className="btn btn-primary sm" autoFocus onClick={() => st.go(i + 1)}>
                Next question
              </button>
            ) : (
              <button className="btn btn-primary sm" autoFocus disabled={st.busy} onClick={() => void st.finish()}>
                Finish
              </button>
            )}
          </div>
        )}
      </>
    );
  }
  return (
    <>
      <div className="unit-test-bar">
        <Countdown deadline={s.deadline!} skew={st.skew} onZero={() => void st.finish()} />
        <span className="muted small">
          {answered} of {s.total} answered{s.counted ? ' · this test counts' : ' · retake, not counted'}
        </span>
        <button className="btn btn-primary sm" disabled={st.busy} onClick={() => void st.finish()}>
          Submit the test
        </button>
      </div>
      {s.questions.map((_, i) => (
        <Question key={i} s={s} i={i} submitLabel={s.answers[i] ? 'Saved · save again' : 'Save'} onAnswer={(a) => void st.answer(i, a)} />
      ))}
    </>
  );
}

/** /units/<n>: one unit, its practice and its test. */
export function UnitPage({ unit }: { unit: number }) {
  const u = unitById(unit);
  const s = useQuizStore((x) => x.set);
  const error = useQuizStore((x) => x.error);
  const mine = useQuizStore((x) => x.mine);
  const signedIn = useAccountStore((x) => x.status === 'signed-in');
  useEffect(() => {
    void useAccountStore.getState().load();
    void useQuizStore.getState().loadUnits();
    return () => useQuizStore.getState().quit();
  }, [unit]);
  useEffect(() => {
    if (signedIn) void useQuizStore.getState().loadMine();
  }, [signedIn]);
  return (
    <div className="page">
      <TopNav />
      <main className="content drill-page">
        <nav className="small">
          <a href={href({ page: 'learn' })}>Learn</a> <span className="muted">/ Unit {unit}</span>
        </nav>
        {!u ? (
          <p className="callout error">No such unit.</p>
        ) : (
          <>
            <h1>
              Unit {u.id}: {u.title}
            </h1>
            {error && <p className="callout error">{error}</p>}
            {s && s.unit === unit ? <Runner s={s} /> : <Overview unit={unit} me={mine?.find((m) => m.id === unit)} />}
          </>
        )}
      </main>
    </div>
  );
}
