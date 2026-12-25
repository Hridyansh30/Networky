// TCP congestion window, round by round: slow start, congestion avoidance,
// and what a timeout (Tahoe) or three duplicate ACKs (Reno) do to it.
//
// The rules are stated in every prompt, because textbooks differ in small
// ways (whether slow start may overshoot ssthresh). Ours: in slow start the
// window doubles each round but never past ssthresh; at or above ssthresh it
// grows by 1 MSS per round.

import type { DrillKind, DrillQuestion, Level } from '../types';

const RULES =
  'Rules: cwnd starts at 1 MSS. While cwnd < ssthresh it doubles every round trip, but never beyond ssthresh. From ssthresh on, it grows by 1 MSS per round trip.';

/** cwnd after each round, starting from round 1 = the first window sent. */
export function cwndRounds(ssthresh: number, rounds: number, loss?: { round: number; kind: 'timeout' | 'dupacks' }): { cwnd: number[]; ssthresh: number } {
  let cwnd = 1;
  let th = ssthresh;
  const out: number[] = [];
  for (let i = 1; i <= rounds; i++) {
    out.push(cwnd);
    if (loss && i === loss.round) {
      th = Math.max(2, Math.floor(cwnd / 2));
      cwnd = loss.kind === 'timeout' ? 1 : th;
      continue;
    }
    cwnd = cwnd < th ? Math.min(cwnd * 2, th) : cwnd + 1;
  }
  return { cwnd: out, ssthresh: th };
}

export const cwnd: DrillKind = {
  id: 'cwnd',
  title: 'TCP congestion window',
  topic: 'Transport',
  summary: 'Slow start, congestion avoidance (AIMD), and what a loss does to cwnd.',
  levels: { 1: 'Slow start into congestion avoidance', 2: 'A timeout (TCP Tahoe)', 3: 'Three duplicate ACKs (TCP Reno)' },
  generate(r, level: Level): DrillQuestion {
    const ssthresh = r.pick([8, 12, 16, 20, 24, 32]);
    if (level === 1) {
      const round = r.int(3, 12);
      const { cwnd: w } = cwndRounds(ssthresh, round);
      return {
        type: 'fields',
        prompt: `${RULES} ssthresh is ${ssthresh} MSS and nothing is lost. What is cwnd, in MSS, during round trip ${round}?`,
        fields: [{ id: 'cwnd', label: `cwnd in round ${round} (MSS)`, format: 'integer' }],
        expected: { cwnd: String(w[round - 1]) },
        explanation: [`Round by round: ${w.join(', ')}.`, `Doubling stops at ssthresh = ${ssthresh}; after that the window grows by one per round (additive increase).`],
      };
    }
    const kind = level === 2 ? 'timeout' : 'dupacks';
    const lossRound = r.int(4, 9);
    const round = lossRound + r.int(1, 5);
    const { cwnd: w, ssthresh: th } = cwndRounds(ssthresh, round, { round: lossRound, kind });
    const what = kind === 'timeout' ? 'a timeout' : 'three duplicate ACKs';
    return {
      type: 'fields',
      prompt: `${RULES} ssthresh starts at ${ssthresh} MSS. During round trip ${lossRound} the sender detects a loss through ${what}. ${kind === 'timeout' ? 'Like TCP Tahoe, it then sets ssthresh to half of cwnd and cwnd to 1 MSS.' : 'Like TCP Reno, it then sets ssthresh to half of cwnd and cwnd to that new ssthresh (fast recovery).'} What are the new ssthresh and cwnd during round trip ${round}?`,
      fields: [
        { id: 'ssthresh', label: 'New ssthresh (MSS)', format: 'integer' },
        { id: 'cwnd', label: `cwnd in round ${round} (MSS)`, format: 'integer' },
      ],
      expected: { ssthresh: String(th), cwnd: String(w[round - 1]) },
      explanation: [
        `Up to the loss: ${w.slice(0, lossRound).join(', ')}.`,
        `In round ${lossRound} cwnd was ${w[lossRound - 1]}, so ssthresh becomes ${th} (multiplicative decrease) and cwnd ${kind === 'timeout' ? 'drops to 1' : `becomes ${th}`}.`,
        `Then: ${w.slice(lossRound).join(', ')}.`,
      ],
    };
  },
};
