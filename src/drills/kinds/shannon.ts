// Shannon capacity C = B log2(1 + SNR), and SNR in decibels.

import type { DrillKind, DrillQuestion, Level } from '../types';

const BANDWIDTHS = [3, 4, 5, 10, 20, 50, 100]; // kHz

export const shannon: DrillKind = {
  id: 'shannon',
  title: 'Shannon capacity',
  topic: 'Link & Physical',
  summary: 'The most a noisy channel can carry: C = B log2(1 + SNR).',
  levels: { 1: 'SNR given as a ratio (2^n - 1)', 2: 'SNR given in decibels', 3: 'The SNR a target rate needs' },
  generate(r, level: Level): DrillQuestion {
    const b = r.pick(BANDWIDTHS);
    if (level === 1) {
      const n = r.int(1, 12);
      const snr = 2 ** n - 1;
      return {
        type: 'fields',
        prompt: `A channel has a bandwidth of ${b} kHz and a signal-to-noise ratio of ${snr} (not in dB). What is its Shannon capacity, in kbps?`,
        fields: [{ id: 'c', label: 'Capacity (kbps)', format: 'decimal', decimals: 1 }],
        expected: { c: String(b * n) },
        explanation: [`C = B log2(1 + SNR) = ${b} x log2(${snr + 1}).`, `${snr + 1} = 2^${n}, so log2 is ${n}: C = ${b} x ${n} = ${b * n} kbps.`],
      };
    }
    if (level === 2) {
      const db = r.pick([10, 20, 30, 40]);
      const snr = 10 ** (db / 10);
      const c = Math.round(b * Math.log2(1 + snr) * 10) / 10;
      return {
        type: 'fields',
        prompt: `A channel has a bandwidth of ${b} kHz and an SNR of ${db} dB. What is its Shannon capacity, in kbps, to one decimal?`,
        fields: [{ id: 'c', label: 'Capacity (kbps)', format: 'decimal', decimals: 1 }],
        expected: { c: String(c) },
        explanation: [`First turn dB into a ratio: SNR = 10^(${db}/10) = ${snr}.`, `C = ${b} x log2(1 + ${snr}) = ${b} x ${Math.log2(1 + snr).toFixed(3)} = ${c} kbps.`],
      };
    }
    const n = r.int(2, 10);
    const target = b * n;
    return {
      type: 'fields',
      prompt: `You need ${target} kbps through a channel of ${b} kHz. What is the smallest signal-to-noise ratio (as a ratio, not dB) that allows it, by Shannon's formula?`,
      fields: [{ id: 'snr', label: 'SNR (ratio)', format: 'integer' }],
      expected: { snr: String(2 ** n - 1) },
      explanation: [`C = B log2(1 + SNR), so log2(1 + SNR) = C / B = ${target} / ${b} = ${n}.`, `1 + SNR = 2^${n} = ${2 ** n}, so SNR = ${2 ** n - 1}.`],
    };
  },
};
