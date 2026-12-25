// Go-Back-N and Selective Repeat: what one lost packet costs.
//
// The rules are in each prompt. Packets 0..M-1, window N, each lost packet
// is lost once only (its retransmission arrives), ACKs are never lost, and
// the sender keeps its window full. A loss is detected by a timeout of the
// lost packet, by which time the whole window after it has been sent.

import type { DrillKind, DrillQuestion, Level } from '../types';

const RULES = 'ACKs are never lost, a lost packet is lost only once, and the sender keeps its window full until the lost packet times out.';

/** Total transmissions with these first-transmission losses (each at least a window apart). */
export function transmissions(m: number, n: number, lost: readonly number[], protocol: 'gbn' | 'sr'): number {
  if (protocol === 'sr') return m + lost.length;
  return m + lost.reduce((s, k) => s + Math.min(n, m - k), 0);
}

export const slidingWindow: DrillKind = {
  id: 'sliding-window',
  title: 'Go-Back-N and Selective Repeat',
  topic: 'Transport',
  summary: 'How many packets get sent when one is lost, in each protocol.',
  levels: { 1: 'One loss, Go-Back-N', 2: 'One loss, both protocols', 3: 'Two losses, and what the receiver throws away' },
  generate(r, level: Level): DrillQuestion {
    const n = r.int(3, 7);
    const m = r.int(2 * n + 2, 20);
    if (level < 3) {
      const k = r.int(0, m - 2);
      const gbn = transmissions(m, n, [k], 'gbn');
      const resent = Math.min(n, m - k);
      const head = `A sender has packets 0 to ${m - 1} to send with a window of ${n}. Packet ${k} is lost on its first transmission. ${RULES}`;
      const why = `Go-Back-N: when packet ${k} times out, packets ${k} to ${k + resent - 1} are outstanding and all ${resent} are sent again: ${m} + ${resent} = ${gbn}.`;
      if (level === 1)
        return {
          type: 'fields',
          prompt: `${head} Using Go-Back-N, how many packet transmissions are there in total, retransmissions included?`,
          fields: [{ id: 'gbn', label: 'Total transmissions (GBN)', format: 'integer' }],
          expected: { gbn: String(gbn) },
          explanation: [`The receiver accepts only in order, so it discards everything after ${k} until ${k} arrives.`, why],
        };
      return {
        type: 'fields',
        prompt: `${head} How many packet transmissions are there in total with Go-Back-N, and with Selective Repeat?`,
        fields: [
          { id: 'gbn', label: 'Go-Back-N', format: 'integer' },
          { id: 'sr', label: 'Selective Repeat', format: 'integer' },
        ],
        expected: { gbn: String(gbn), sr: String(m + 1) },
        explanation: [why, `Selective Repeat buffers the packets after ${k} and resends only packet ${k}: ${m} + 1 = ${m + 1}.`],
      };
    }
    const a = r.int(0, m - 2 * n - 1);
    const b = r.int(a + n, m - 1);
    const gbn = transmissions(m, n, [a, b], 'gbn');
    const discarded = Math.min(n, m - a) - 1 + Math.min(n, m - b) - 1;
    return {
      type: 'fields',
      prompt: `A sender has packets 0 to ${m - 1} to send with a window of ${n}. Packets ${a} and ${b} are each lost on their first transmission. ${RULES} With Go-Back-N, how many transmissions are there in total, and how many packets that DID arrive does the receiver discard?`,
      fields: [
        { id: 'gbn', label: 'Total transmissions', format: 'integer' },
        { id: 'discarded', label: 'Arrived but discarded', format: 'integer' },
      ],
      expected: { gbn: String(gbn), discarded: String(discarded) },
      explanation: [
        `Each loss makes the sender resend the lost packet and the rest of its window: ${Math.min(n, m - a)} for packet ${a}, ${Math.min(n, m - b)} for packet ${b}. Total ${m} + ${Math.min(n, m - a)} + ${Math.min(n, m - b)} = ${gbn}.`,
        `The packets after each lost one in its window arrived out of order, and a Go-Back-N receiver discards them: ${Math.min(n, m - a) - 1} + ${Math.min(n, m - b) - 1} = ${discarded}.`,
      ],
    };
  },
};
