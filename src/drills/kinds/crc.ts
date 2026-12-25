// CRC: the remainder of mod-2 division, and the frame that is sent.

import type { DrillKind, DrillQuestion, Level } from '../types';

/** Generators (most significant bit first) and their common names. */
const GENERATORS: Record<Level, string[]> = {
  1: ['1011', '1101', '1001'],
  2: ['1011', '1101', '10011', '11001'],
  3: ['10011', '11001', '100101', '110101'],
};

/** Mod-2 long division, bit by bit. Returns the remainder, generator length - 1 bits. */
export function crcRemainder(data: string, gen: string): string {
  const r = gen.length - 1;
  const bits = (data + '0'.repeat(r)).split('').map(Number);
  const g = gen.split('').map(Number);
  for (let i = 0; i + g.length <= bits.length; i++) {
    if (bits[i] === 0) continue;
    for (let j = 0; j < g.length; j++) bits[i + j] ^= g[j];
  }
  return bits.slice(bits.length - r).join('');
}

export const crc: DrillKind = {
  id: 'crc',
  title: 'CRC remainder',
  topic: 'Link & Physical',
  summary: 'Divide by the generator in mod-2 arithmetic and find the check bits.',
  levels: { 1: '6-bit data, 4-bit generator', 2: 'Up to 10-bit data', 3: 'Longer data, and the transmitted frame' },
  generate(r, level: Level): DrillQuestion {
    const gen = r.pick(GENERATORS[level]);
    const n = level === 1 ? 6 : level === 2 ? r.int(7, 10) : r.int(9, 12);
    const data = '1' + Array.from({ length: n - 1 }, () => r.int(0, 1)).join('');
    const rem = crcRemainder(data, gen);
    const k = gen.length - 1;
    const steps = [`The generator ${gen} has ${gen.length} bits, so the remainder has ${k}: append ${k} zeros, giving ${data}${'0'.repeat(k)}.`, `Divide by ${gen} using XOR (mod-2 subtraction, no borrows) wherever the leading bit is 1.`, `What is left is the remainder: ${rem}.`];
    if (level < 3)
      return {
        type: 'fields',
        prompt: `Data ${data} is sent with a CRC. The generator is ${gen}. What is the CRC remainder?`,
        fields: [{ id: 'crc', label: 'Remainder', format: 'bits', placeholder: '0'.repeat(k) }],
        expected: { crc: rem },
        explanation: steps,
      };
    return {
      type: 'fields',
      prompt: `Data ${data} is sent with a CRC. The generator is ${gen}. What is the remainder, and what frame is transmitted?`,
      fields: [
        { id: 'crc', label: 'Remainder', format: 'bits', placeholder: '0'.repeat(k) },
        { id: 'frame', label: 'Transmitted bits', format: 'bits' },
      ],
      expected: { crc: rem, frame: data + rem },
      explanation: [...steps, `The sender transmits the data followed by the remainder: ${data}${rem}. The receiver divides that by ${gen} and expects remainder 0.`],
    };
  },
};
