// The course numericals (delay, throughput, Dijkstra, distance vector,
// Go-Back-N / Selective Repeat, cwnd, CRC, Shannon), each answer key
// checked by an independent method: read the numbers back out of the prompt
// the learner sees, and solve it another way.
import { describe, expect, it } from 'vitest';
import { checkAnswer, drillKind, LEVELS, questionAt, SET_SIZE, type DrillQuestion, type Level } from '.';

const seeds = Array.from({ length: 600 }, (_, i) => (i * 2654435761) >>> 0);
function* all(id: string): Generator<{ q: DrillQuestion; level: Level }> {
  const kind = drillKind(id)!;
  for (const level of LEVELS) for (const seed of seeds) yield { q: questionAt(kind, seed, seed % SET_SIZE, level), level };
}
const num = (re: RegExp, s: string) => Number(re.exec(s)![1]);
const expected = (q: DrillQuestion, f: string) => (q.type === 'fields' ? q.expected[f] : q.expected.choice);
const close = (a: string | undefined, b: number, unit: number) => expect(Math.abs(Number(a) - b)).toBeLessThanOrEqual(unit);

describe('course numericals against independent methods', () => {
  it('delay: in seconds, with floating point, then converted', () => {
    for (const { q, level } of all('delay')) {
      const bytes = num(/(\d+)-byte/, q.prompt);
      const mbps = num(/(\d+) Mbps/, q.prompt);
      const trans = (bytes * 8) / (mbps * 1e6);
      if (level === 1) close(expected(q, 'trans'), trans * 1000, 1e-9);
      else {
        const km = num(/(\d+) km/, q.prompt);
        const prop = (km * 1000) / 2e8;
        if (level === 2) close(expected(q, 'total'), (trans + prop) * 1000, 1e-9);
        else close(expected(q, 'total'), num(/: (\d) links/, q.prompt) * (trans + prop) * 1000, 1e-9);
      }
    }
  });

  it('throughput: the minimum of the numbers in the path', () => {
    for (const { q, level } of all('throughput')) {
      if (level === 3) {
        const flows = num(/^(\d+) downloads/, q.prompt);
        const core = num(/core link of (\d+)/, q.prompt);
        close(expected(q, 'tput'), Math.min(num(/uplink (\d+)/, q.prompt), num(/downlink (\d+)/, q.prompt), core / flows), 1e-9);
        continue;
      }
      const path = /in a row: ([^.]+)\./.exec(q.prompt)![1].match(/\d+/g)!.map(Number);
      expect(Number(expected(q, 'tput'))).toBe(Math.min(...path));
      if (level === 2) close(expected(q, 'time'), (num(/A (\d+) MB/, q.prompt) * 8e6) / (Math.min(...path) * 1e6), 0.005);
    }
  });

  it('CRC: as polynomials over GF(2) with BigInt, and the frame divides evenly', () => {
    const mod2 = (x: bigint, g: bigint) => {
      const gl = g.toString(2).length;
      while (x.toString(2).length >= gl) x ^= g << BigInt(x.toString(2).length - gl);
      return x;
    };
    for (const { q, level } of all('crc')) {
      const [, data, gen] = /Data (\d+) .*generator is (\d+)/.exec(q.prompt)!;
      const k = gen.length - 1;
      const rem = mod2(BigInt(`0b${data}`) << BigInt(k), BigInt(`0b${gen}`));
      expect(expected(q, 'crc')).toBe(rem.toString(2).padStart(k, '0'));
      if (level === 3) expect(mod2(BigInt(`0b${expected(q, 'frame')}`), BigInt(`0b${gen}`))).toBe(0n);
    }
  });

  it('Shannon: straight from the formula', () => {
    for (const { q, level } of all('shannon')) {
      const b = num(/(\d+) kHz/, q.prompt);
      if (level === 1) close(expected(q, 'c'), b * Math.log2(1 + num(/ratio of (\d+)/, q.prompt)), 1e-9);
      if (level === 2) close(expected(q, 'c'), b * Math.log2(1 + 10 ** (num(/SNR of (\d+) dB/, q.prompt) / 10)), 0.05);
      if (level === 3) {
        const snr = Number(expected(q, 'snr'));
        expect(b * Math.log2(1 + snr)).toBeCloseTo(num(/need (\d+) kbps/, q.prompt), 9);
        expect(b * Math.log2(snr)).toBeLessThan(num(/need (\d+) kbps/, q.prompt)); // one less would not do
      }
    }
  });

  it('cwnd: an event-by-event simulation of the stated rules', () => {
    for (const { q, level } of all('cwnd')) {
      let th = num(/ssthresh (?:is|starts at) (\d+)/, q.prompt);
      const round = num(/during round trip (\d+)\?/, q.prompt);
      const loss = level > 1 ? num(/During round trip (\d+) the sender/, q.prompt) : -1;
      let w = 1;
      for (let i = 1; i < round; i++) {
        if (i === loss) {
          th = Math.max(2, Math.floor(w / 2));
          w = level === 2 ? 1 : th;
        } else if (w < th) w = w * 2 > th ? th : w * 2;
        else w += 1;
      }
      expect(Number(expected(q, 'cwnd'))).toBe(w);
      if (level > 1) expect(Number(expected(q, 'ssthresh'))).toBe(th);
    }
  });

  it('Go-Back-N and Selective Repeat: a sender simulation, packet by packet', () => {
    const simulate = (m: number, n: number, lost: number[], sr: boolean) => {
      const firstLoss = new Set(lost);
      const lostNow = new Set<number>();
      let base = 0;
      let next = 0;
      let sent = 0;
      let discarded = 0;
      while (base < m) {
        while (next < Math.min(base + n, m)) {
          sent++;
          if (firstLoss.delete(next)) lostNow.add(next);
          next++;
        }
        const low = Math.min(Infinity, ...[...lostNow].filter((x) => x >= base));
        if (low > base) {
          base = Math.min(next, low); // cumulative ACKs slide the window
          continue;
        }
        lostNow.delete(base); // the lost packet times out
        if (sr) {
          sent++;
          base = Math.min(next, Math.min(Infinity, ...[...lostNow]));
        } else {
          discarded += next - base - 1;
          next = base;
        }
      }
      return { sent, discarded };
    };
    for (const { q, level } of all('sliding-window')) {
      const m = num(/packets 0 to (\d+)/, q.prompt) + 1;
      const n = num(/window of (\d+)/, q.prompt);
      const lost = level < 3 ? [num(/Packet (\d+) is lost/, q.prompt)] : (/Packets (\d+) and (\d+)/.exec(q.prompt)!.slice(1).map(Number) as number[]);
      const gbn = simulate(m, n, lost, false);
      expect(Number(expected(q, 'gbn'))).toBe(gbn.sent);
      if (level === 2) expect(Number(expected(q, 'sr'))).toBe(simulate(m, n, lost, true).sent);
      if (level === 3) expect(Number(expected(q, 'discarded'))).toBe(gbn.discarded);
    }
  });

  it("Dijkstra: Floyd-Warshall gives the same costs and first hops", () => {
    for (const { q } of all('dijkstra')) {
      const edges = [...q.prompt.matchAll(/([A-G])-([A-G]) (\d)/g)].map((m) => [m[1], m[2], Number(m[3])] as const);
      const nodes = [...new Set(edges.flatMap(([a, b]) => [a, b]))];
      const d: Record<string, Record<string, number>> = {};
      for (const a of nodes) d[a] = Object.fromEntries(nodes.map((b) => [b, a === b ? 0 : Infinity]));
      for (const [a, b, w] of edges) d[a][b] = d[b][a] = Math.min(d[a][b], w);
      for (const k of nodes) for (const i of nodes) for (const j of nodes) d[i][j] = Math.min(d[i][j], d[i][k] + d[k][j]);
      const dst = /A to ([A-G])\?|packets for ([A-G]) to\?/.exec(q.prompt)!.slice(1).find(Boolean)!;
      if (q.type === 'fields') expect(Number(q.expected.cost)).toBe(d.A[dst]);
      else {
        const hops = edges.filter(([a, b]) => a === 'A' || b === 'A').map(([a, b, w]) => [a === 'A' ? b : a, w] as const).filter(([v, w]) => w + d[v][dst] === d.A[dst]);
        expect(hops.map(([v]) => v)).toEqual([q.expected.choice]); // exactly one way
      }
    }
  });

  it('distance vector: the minimum over the stated neighbours', () => {
    for (const { q } of all('distance-vector')) {
      const rows = [...q.prompt.matchAll(/([B-E]): link cost (\d+), \1 says its distance to Z is (\d+)/g)].map((m) => ({ n: m[1], c: Number(m[2]), d: Number(m[3]) }));
      const change = /link to ([B-E]) changes to (\d+)/.exec(q.prompt);
      if (change) rows.find((r) => r.n === change[1])!.c = Number(change[2]);
      const totals = rows.map((r) => r.c + r.d);
      const best = Math.min(...totals);
      if (q.type === 'fields') expect(Number(q.expected.dist)).toBe(best);
      else expect(q.expected.choice).toBe(rows[totals.indexOf(best)].n);
      expect(totals.filter((t) => t === best)).toHaveLength(1);
    }
  });

  it('reads decimals with a one-unit tolerance and keeps CRC leading zeros', () => {
    const q = questionAt(drillKind('crc')!, 7, 0, 1);
    if (q.type !== 'fields') throw new Error('fields');
    const rem = q.expected.crc;
    expect(checkAnswer(q, { crc: rem }).correct).toBe(true);
    if (rem.startsWith('0')) expect(checkAnswer(q, { crc: rem.replace(/^0+/, '') || '0' }).fields.crc.problem).toMatch(/leading zeros/);
    const d = questionAt(drillKind('delay')!, 3, 0, 2);
    if (d.type !== 'fields') throw new Error('fields');
    const near = String(Number(d.expected.total) + 0.001);
    expect(checkAnswer(d, { ...d.expected, total: near }).fields.total.correct).toBe(true);
    expect(checkAnswer(d, { ...d.expected, total: String(Number(d.expected.total) + 0.01) }).fields.total.correct).toBe(false);
    expect(checkAnswer(d, { ...d.expected, total: '12 ms' }).fields.total.problem).toMatch(/no units/);
  });
});
