// The AI tutor tab on a problem page (phase 8, server/routes/tutor.ts).
//
// Shown only when it can work: the server says the tutor is on, you are
// signed in, and the problem has a server attempt. The conversation lives in
// this component only: nothing is stored, on the server or in the browser.

import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import type { TutorAnswer, TutorUsage } from '../api/types';
import { serialize } from '../model/serialize';
import { useAccountStore } from '../store/accountStore';
import { useProblemStore } from '../store/problemStore';
import { useTopologyStore } from '../store/topologyStore';
import { Icon } from './icons';

export const QUESTION_MAX = 500;

/** Whether the Tutor tab belongs on this problem page. */
export function useTutorAvailable(predict: boolean): boolean {
  const on = useAccountStore((s) => !!s.meta?.tutor && s.status === 'signed-in');
  const attemptId = useProblemStore((s) => (s.remote ? s.attemptId : null));
  return on && !!attemptId && !predict;
}

interface Exchange {
  question: string;
  answer: string;
}

export function TutorPanel() {
  const attemptId = useProblemStore((s) => s.attemptId);
  const [left, setLeft] = useState<number | null>(null);
  const [perDay, setPerDay] = useState(5);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<Exchange[]>([]);

  useEffect(() => {
    let live = true;
    api<TutorUsage>('GET', '/me/tutor')
      .then((u) => {
        if (!live) return;
        setLeft(u.left);
        setPerDay(u.perDay);
      })
      .catch(() => live && setLeft(null));
    return () => {
      live = false;
    };
  }, []);

  const ask = async () => {
    const q = question.trim();
    if (!attemptId || q.length < 3 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { topology, layout } = useTopologyStore.getState();
      const r = await api<TutorAnswer>('POST', `/attempts/${attemptId}/tutor`, { question: q, network: serialize({ topology, layout }) });
      setLog((l) => [...l, { question: q, answer: r.answer }]);
      setLeft(r.left);
      setQuestion('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The tutor could not answer.');
      if (e instanceof ApiError && e.code === 'tutor_limit') setLeft(0);
    } finally {
      setBusy(false);
    }
  };

  const out = left === 0;
  return (
    <div className="tutor-tab">
      <p className="muted small">
        Ask about this problem. The tutor sees the problem, your network as it is now and your visible test results. It points you at evidence and the next command to try; it will not
        write the configuration for you. It can be wrong: check what it says in the CLI.
      </p>
      {log.map((x, i) => (
        <div key={i} className="tutor-exchange">
          <p className="tutor-q">{x.question}</p>
          <p className="tutor-a">{x.answer}</p>
        </div>
      ))}
      {error && (
        <div className="callout error" role="alert">
          <Icon.Alert size={16} /> {error}
        </div>
      )}
      <label className="tutor-ask">
        <span className="sr-only">Your question</span>
        <textarea
          rows={3}
          maxLength={QUESTION_MAX}
          value={question}
          disabled={busy || out}
          placeholder={out ? 'No questions left today.' : 'Why does PC1 still not reach the server?'}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void ask();
          }}
        />
      </label>
      <div className="tutor-foot">
        <span className="muted small">{left === null ? '' : `${left} of ${perDay} questions left today (resets 00:00 UTC)`}</span>
        <button className="btn sm btn-primary" onClick={() => void ask()} disabled={busy || out || question.trim().length < 3}>
          {busy ? 'Thinking…' : 'Ask'}
        </button>
      </div>
    </div>
  );
}
