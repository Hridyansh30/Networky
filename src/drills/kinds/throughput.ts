// End-to-end throughput: the slowest link decides, and a shared link is split.

import type { DrillKind, DrillQuestion, Level } from '../types';

const RATES = [2, 4, 5, 8, 10, 16, 20, 25, 40, 50, 100];

export const throughput: DrillKind = {
  id: 'throughput',
  title: 'Bottleneck throughput',
  topic: 'Network Basics',
  summary: 'The slowest link on the path sets the speed, and how long a download takes.',
  levels: { 1: 'Two links', 2: 'Three links, and the download time', 3: 'A core link shared by several downloads' },
  generate(r, level: Level): DrillQuestion {
    const rates = r.distinct(level === 1 ? 2 : 3, 0, RATES.length - 1).map((i) => RATES[i]);
    if (level === 3) {
      const flows = r.pick([2, 4, 5, 10]);
      const core = r.pick([100, 200, 400, 500, 1000]);
      const server = r.pick([20, 25, 40, 50, 100]);
      const client = r.pick([10, 20, 25, 40, 50]);
      const share = core / flows;
      const tput = Math.min(server, client, share);
      return {
        type: 'fields',
        prompt: `${flows} downloads run at once. Each goes from its own server (uplink ${server} Mbps) through one shared core link of ${core} Mbps to its own client (downlink ${client} Mbps). The core link is shared equally. What throughput does each download get, in Mbps?`,
        fields: [{ id: 'tput', label: 'Throughput per download (Mbps)', format: 'decimal', decimals: 1 }],
        expected: { tput: String(tput) },
        explanation: [`The core link gives each download ${core} / ${flows} = ${share} Mbps.`, `Each download is limited by the smallest of its server link, its share of the core and its client link: min(${server}, ${share}, ${client}) = ${tput} Mbps.`],
      };
    }
    const tput = Math.min(...rates);
    const path = rates.map((x) => `${x} Mbps`).join(', then ');
    if (level === 1)
      return {
        type: 'fields',
        prompt: `A file goes from a server to a client over two links in a row: ${path}. Nothing else uses them. What is the end-to-end throughput, in Mbps?`,
        fields: [{ id: 'tput', label: 'Throughput (Mbps)', format: 'integer' }],
        expected: { tput: String(tput) },
        explanation: [`Bits can't leave the path faster than its slowest link carries them: min(${rates.join(', ')}) = ${tput} Mbps.`],
      };
    const mb = r.pick([5, 10, 20, 25, 40, 50, 100]);
    const seconds = (mb * 8) / tput;
    return {
      type: 'fields',
      prompt: `A ${mb} MB file (1 MB = 10^6 bytes) goes over three links in a row: ${path}. Nothing else uses them; ignore propagation. What is the throughput in Mbps, and how many seconds does the transfer take?`,
      fields: [
        { id: 'tput', label: 'Throughput (Mbps)', format: 'integer' },
        { id: 'time', label: 'Time (s)', format: 'decimal', decimals: 2 },
      ],
      expected: { tput: String(tput), time: String(Math.round(seconds * 100) / 100) },
      explanation: [`Throughput = min(${rates.join(', ')}) = ${tput} Mbps.`, `${mb} MB = ${mb * 8} megabits; ${mb * 8} / ${tput} = ${Math.round(seconds * 100) / 100} s.`],
    };
  },
};
