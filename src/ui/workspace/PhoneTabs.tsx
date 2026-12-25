// The problem page on a phone. Three columns (problem, canvas, inspector)
// can't fit a 390 px screen, so below 760 px the page shows one view at a
// time and these two tabs switch between them:
//
//   Problem  the statement, tests, hints and solution (the left panel)
//   Network  the canvas, then the selected device's settings and the ping dock
//
// Run and Submit stay in the top bar in both views. When a grade comes back
// the page switches to Problem by itself, where the result is shown.
// On wider screens the tabs are hidden by CSS and both views show at once.

import { useReactFlow } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';

export type PhoneView = 'problem' | 'network';

/** The current view, switched to 'problem' whenever `report` changes to a new result. */
export function usePhoneView(report: unknown): [PhoneView, (v: PhoneView) => void] {
  const [view, setView] = useState<PhoneView>('problem');
  const last = useRef(report);
  useEffect(() => {
    if (report && report !== last.current) setView('problem');
    last.current = report;
  }, [report]);
  return [view, setView];
}

export function PhoneTabs({ view, onChange }: { view: PhoneView; onChange: (v: PhoneView) => void }) {
  // The canvas was hidden (0 px wide) while the Problem tab showed, so it
  // could not fit the network then: fit it once it is on screen.
  const flow = useReactFlow();
  useEffect(() => {
    if (view !== 'network') return;
    const t = setTimeout(() => void flow.fitView({ maxZoom: 1.1, padding: 0.15 }), 50);
    return () => clearTimeout(t);
  }, [view, flow]);
  return (
    <div className="phone-tabs tabs" role="tablist" aria-label="View">
      {(
        [
          ['problem', 'Problem'],
          ['network', 'Network'],
        ] as const
      ).map(([id, label]) => (
        <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}
