// The one grading entry point the app uses, by slug: look the problem up in
// the catalog, rebuild the variant from its seed, grade. The worker and the
// main-thread fallback both call this, so they cannot disagree.
//
// It takes a slug, not a spec, because a spec holds functions (the networks
// are code) and functions cannot be posted to a worker. The phase 6 server
// judge will take the same request.
//
// Private problems are not in the catalog: the request then carries their
// public half (plain JSON, problems/publicHalf.ts). It has the shown tests
// only, so it can Run but never Submit: hidden tests exist on the server
// alone.

import type { Topology } from '../model/types';
import { problemBySlug } from '../problems/catalog';
import { instantiate } from '../problems/params';
import { fromPublicProblem, type PublicProblem } from '../problems/publicHalf';
import { grade } from './grade';
import type { GradeReport } from './types';

export interface GradeRequest {
  slug: string;
  seed?: number;
  scope: 'run' | 'submit';
  topology: Topology;
  /** Private problems: the public half the page opened. */
  problem?: PublicProblem;
}

export function gradeProblem(req: GradeRequest): GradeReport {
  if (req.problem && req.scope !== 'run') throw new Error('Private problems are submitted on the server.');
  const spec = req.problem ? fromPublicProblem(req.problem) : problemBySlug(req.slug);
  if (!spec) throw new Error(`Unknown problem '${req.slug}'`);
  const variant = instantiate(spec, req.seed);
  return grade(req.topology, variant, { scope: req.scope, seed: req.seed });
}
