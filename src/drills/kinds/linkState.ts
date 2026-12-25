// Dijkstra on a small weighted graph: shortest cost, and the first hop.
// Graphs are drawn until the answer is unique (one shortest path), so a
// learner never has to guess a tie-break rule.

import type { Rng } from '../../problems/random';
import type { DrillKind, DrillQuestion, Level } from '../types';

export type Edge = [string, string, number];

export function dijkstra(nodes: readonly string[], edges: readonly Edge[], src: string): { dist: Record<string, number>; prev: Record<string, string | null> } {
  const dist: Record<string, number> = Object.fromEntries(nodes.map((n) => [n, Infinity]));
  const prev: Record<string, string | null> = Object.fromEntries(nodes.map((n) => [n, null]));
  dist[src] = 0;
  const done = new Set<string>();
  while (done.size < nodes.length) {
    const u = nodes.filter((n) => !done.has(n)).sort((a, b) => dist[a] - dist[b])[0];
    if (dist[u] === Infinity) break;
    done.add(u);
    for (const [a, b, w] of edges) {
      const v = a === u ? b : b === u ? a : null;
      if (v && dist[u] + w < dist[v]) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }
  return { dist, prev };
}

/** Number of shortest paths from src to dst (counts ties). */
function shortestCount(nodes: readonly string[], edges: readonly Edge[], src: string, dst: string): number {
  const { dist } = dijkstra(nodes, edges, src);
  const memo = new Map<string, number>();
  const count = (v: string): number => {
    if (v === src) return 1;
    if (memo.has(v)) return memo.get(v)!;
    let c = 0;
    for (const [a, b, w] of edges) {
      const u = a === v ? b : b === v ? a : null;
      if (u && dist[u] + w === dist[v]) c += count(u);
    }
    memo.set(v, c);
    return c;
  };
  return count(dst);
}

export function firstHop(prev: Record<string, string | null>, src: string, dst: string): string {
  let v = dst;
  while (prev[v] !== src) v = prev[v]!;
  return v;
}

function graph(r: Rng, size: number): Edge[] {
  const nodes = 'ABCDEFG'.slice(0, size).split('');
  const edges: Edge[] = [];
  // A random spanning tree keeps it connected; extra edges make it interesting.
  for (let i = 1; i < size; i++) edges.push([nodes[r.int(0, i - 1)], nodes[i], r.int(1, 9)]);
  const extra = r.int(size - 2, size);
  for (let t = 0; t < extra * 3 && edges.length < size - 1 + extra; t++) {
    const [a, b] = r.distinct(2, 0, size - 1).map((i) => nodes[i]);
    if (!edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) edges.push([a, b, r.int(1, 9)]);
  }
  return edges;
}

export const linkState: DrillKind = {
  id: 'dijkstra',
  title: "Dijkstra's shortest paths",
  topic: 'Routing',
  summary: 'What link-state routing (OSPF) computes: least-cost paths and next hops.',
  levels: { 1: '4 routers', 2: '5 routers', 3: '6 routers' },
  generate(r, level: Level): DrillQuestion {
    const size = level + 3;
    const nodes = 'ABCDEFG'.slice(0, size).split('');
    for (;;) {
      const edges = graph(r, size);
      const dst = nodes[r.int(2, size - 1)];
      if (shortestCount(nodes, edges, 'A', dst) !== 1) continue;
      const { dist, prev } = dijkstra(nodes, edges, 'A');
      if (prev[dst] === 'A' && level > 1) continue; // a direct link is too easy above level 1
      const hop = firstHop(prev, 'A', dst);
      const neighbours = edges.flatMap(([a, b]) => (a === 'A' ? [b] : b === 'A' ? [a] : []));
      if (neighbours.length < 2) continue;
      const list = edges.map(([a, b, w]) => `${a}-${b} ${w}`).join(', ');
      const path: string[] = [dst];
      while (path[0] !== 'A') path.unshift(prev[path[0]]!);
      const asks = r.int(0, 1);
      const explanation = [`Run Dijkstra from A: settle the closest unsettled router each step and relax its links.`, `Final costs from A: ${nodes.map((n) => `${n} ${dist[n]}`).join(', ')}.`, `The least-cost path to ${dst} is ${path.join(' -> ')} (cost ${dist[dst]}), so A forwards to ${hop}.`];
      if (asks === 0)
        return {
          type: 'fields',
          prompt: `Routers and link costs: ${list}. What is the least cost from A to ${dst}?`,
          fields: [{ id: 'cost', label: `Cost A to ${dst}`, format: 'integer' }],
          expected: { cost: String(dist[dst]) },
          explanation,
        };
      return {
        type: 'choice',
        prompt: `Routers and link costs: ${list}. Using least-cost paths, which neighbour does A send packets for ${dst} to?`,
        choices: [...new Set(neighbours)].sort(),
        expected: { choice: hop },
        explanation,
      };
    }
  },
};
