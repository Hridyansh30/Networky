// Transmission and propagation delay, and store-and-forward over several links.
//
// Every number is picked so the exact answer has at most 3 decimals in ms
// (whole microseconds): 8 x packet size divides every link rate in the list,
// and distance / (2 x 10^8 m/s) is 5 us per km.

import type { DrillKind, DrillQuestion, Level } from '../types';

const SIZES = [500, 1000, 1250, 1500]; // bytes
const RATES = [1, 2, 4, 5, 8, 10, 20, 25, 50, 100]; // Mbps
const SPEED_KM_PER_MS = 200; // 2 x 10^8 m/s

/** Microseconds to ms text with up to 3 decimals: 1250 -> "1.25". */
export const ms = (us: number) => String(us / 1000);

export const delay: DrillKind = {
  id: 'delay',
  title: 'Transmission and propagation delay',
  topic: 'Network Basics',
  summary: 'How long a packet takes to leave a link, cross it, and cross several links.',
  levels: { 1: 'Transmission delay (L / R)', 2: 'Transmission plus propagation over one link', 3: 'End to end over several store-and-forward links' },
  generate(r, level: Level): DrillQuestion {
    const bytes = r.pick(SIZES);
    const rate = r.pick(RATES);
    const transUs = (bytes * 8) / rate; // bits / (bits per us)
    const field = (id: string, label: string) => ({ id, label, format: 'decimal' as const, decimals: 3, placeholder: 'ms' });
    const trans = [`Transmission delay = L / R = ${bytes * 8} bits / ${rate} Mbps = ${ms(transUs)} ms.`];
    if (level === 1)
      return {
        type: 'fields',
        prompt: `A router sends a ${bytes}-byte packet onto a ${rate} Mbps link. What is the transmission delay, in milliseconds?`,
        fields: [field('trans', 'Transmission delay (ms)')],
        expected: { trans: ms(transUs) },
        explanation: [`${bytes} bytes = ${bytes * 8} bits; ${rate} Mbps = ${rate} bits per microsecond.`, ...trans, 'It depends only on the packet size and the link rate, not on the distance.'],
      };
    if (level === 2) {
      const km = r.int(1, 60) * 50;
      const propUs = (km / SPEED_KM_PER_MS) * 1000;
      return {
        type: 'fields',
        prompt: `A ${bytes}-byte packet crosses one ${rate} Mbps link that is ${km} km long. Signals travel at 2 x 10^8 m/s. Ignore processing and queueing. What are the transmission delay, the propagation delay and the total, in milliseconds?`,
        fields: [field('trans', 'Transmission (ms)'), field('prop', 'Propagation (ms)'), field('total', 'Total (ms)')],
        expected: { trans: ms(transUs), prop: ms(propUs), total: ms(transUs + propUs) },
        explanation: [...trans, `Propagation delay = d / s = ${km} km / 200 km per ms = ${ms(propUs)} ms.`, `Total = ${ms(transUs)} + ${ms(propUs)} = ${ms(transUs + propUs)} ms.`],
      };
    }
    const links = r.int(2, 4);
    const km = r.int(1, 20) * 50;
    const propUs = (km / SPEED_KM_PER_MS) * 1000;
    const totalUs = links * (transUs + propUs);
    return {
      type: 'fields',
      prompt: `A ${bytes}-byte packet goes from host A to host B through ${links - 1} router${links > 2 ? 's' : ''}: ${links} links in a row, each ${rate} Mbps and ${km} km long. Every router stores the whole packet before forwarding it. Signals travel at 2 x 10^8 m/s; ignore processing and queueing. How long from the first bit leaving A until the last bit arrives at B, in milliseconds?`,
      fields: [field('total', 'End-to-end delay (ms)')],
      expected: { total: ms(totalUs) },
      explanation: [
        ...trans,
        `Propagation per link = ${km} km / 200 km per ms = ${ms(propUs)} ms.`,
        `Store-and-forward: each of the ${links} links costs a full transmission plus its propagation.`,
        `Total = ${links} x (${ms(transUs)} + ${ms(propUs)}) = ${ms(totalUs)} ms.`,
      ],
    };
  },
};
