// One Bellman-Ford step of distance-vector routing (RIP):
// D_x(y) = min over neighbours v of c(x, v) + D_v(y).

import type { DrillKind, DrillQuestion, Level } from '../types';

export const distanceVector: DrillKind = {
  id: 'distance-vector',
  title: 'Distance-vector update',
  topic: 'Routing',
  summary: 'What a RIP router does with its neighbours\' vectors: Bellman-Ford, one step.',
  levels: { 1: 'Two neighbours', 2: 'Three neighbours', 3: 'Four neighbours, and a link cost that changes' },
  generate(r, level: Level): DrillQuestion {
    const names = ['B', 'C', 'D', 'E'].slice(0, level + 1);
    for (;;) {
      const link = names.map(() => r.int(1, 9));
      const their = names.map(() => r.int(1, 12));
      let changed: { i: number; to: number } | null = null;
      if (level === 3) {
        const i = r.int(0, names.length - 1);
        changed = { i, to: link[i] + r.pick([-3, -2, 2, 3, 5]) };
        if (changed.to < 1) continue;
      }
      const cost = link.map((c, i) => (changed && changed.i === i ? changed.to : c));
      const totals = cost.map((c, i) => c + their[i]);
      const best = Math.min(...totals);
      if (totals.filter((t) => t === best).length !== 1) continue;
      const via = names[totals.indexOf(best)];
      const rows = names.map((n, i) => `${n}: link cost ${link[i]}, ${n} says its distance to Z is ${their[i]}`).join('; ');
      const change = changed ? ` Then the cost of the link to ${names[changed.i]} changes to ${changed.to}.` : '';
      const prompt = `Router A runs distance-vector routing. Its neighbours: ${rows}.${change}`;
      const explanation = [`D_A(Z) = min over neighbours of (link cost + their distance): ${names.map((n, i) => `${n} ${cost[i]} + ${their[i]} = ${totals[i]}`).join(', ')}.`, `The minimum is ${best}, through ${via}.`];
      if (r.int(0, 1) === 0)
        return { type: 'fields', prompt: `${prompt} What is A's new distance to Z?`, fields: [{ id: 'dist', label: 'Distance to Z', format: 'integer' }], expected: { dist: String(best) }, explanation };
      return { type: 'choice', prompt: `${prompt} Which neighbour does A now use to reach Z?`, choices: names, expected: { choice: via }, explanation };
    }
  },
};
