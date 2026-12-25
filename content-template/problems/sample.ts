// A SAMPLE private problem: it shows the format and proves the pipeline.
//
// Everything in this folder is public (it is in the public repo as a
// template), so this problem's hidden tests are not secret. Real private
// problems are written in the private content repo, never here. Delete this
// one from your copy once it has real problems (docs/private-content.md).
//
// Imports go to '../../src/...': the content repo is checked out at
// <networky>/.private-content, the same depth as this template.

import { Draft } from '../../src/model/draft';
import type { Params, ProblemSpec } from '../../src/problems/spec';

/** PC1 ─ R1 ─ PC2. R1's second port has no address yet. */
function net(p: Params, r1b?: { address: string; len: number }) {
  const a = Number(p.a);
  const b = Number(p.b);
  const d = new Draft({ stableIds: true })
    .dev('pc', 'PC1', 0, 120)
    .dev('router', 'R1', 240, 0)
    .dev('pc', 'PC2', 480, 120)
    .link('PC1', 'FastEthernet0', 'R1', 'GigabitEthernet0/0', 'copper-cross')
    .link('R1', 'GigabitEthernet0/1', 'PC2', 'FastEthernet0', 'copper-cross')
    .ip('PC1', 'FastEthernet0', `10.${a}.0.10`, 24)
    .gw('PC1', `10.${a}.0.1`)
    .ip('R1', 'GigabitEthernet0/0', `10.${a}.0.1`, 24)
    .ip('PC2', 'FastEthernet0', `10.${b}.0.10`, 24)
    .gw('PC2', `10.${b}.0.1`);
  if (r1b) d.ip('R1', 'GigabitEthernet0/1', r1b.address, r1b.len);
  return d.done();
}

export const sampleGateway: ProblemSpec = {
  slug: 'sample-second-lan',
  version: 1,
  title: 'Sample: bring up the second LAN',
  topic: 'Routing',
  difficulty: 'medium',
  type: 'configure',
  statement:
    'R1 connects two LANs: 10.{{a}}.0.0/24 on GigabitEthernet0/0 and 10.{{b}}.0.0/24 on GigabitEthernet0/1. PC2 is set up and uses 10.{{b}}.0.1 as its gateway, but R1\'s second port has no address, so the two LANs cannot talk.\n\nGive R1 the gateway address PC2 expects.',
  requirements: [
    {
      id: 'gateway',
      text: 'R1 is the gateway of 10.{{b}}.0.0/24',
      hints: ['A router port needs an address inside the LAN it is plugged into.', 'PC2 already says which address its gateway has.', 'On R1: interface gi0/1, ip address 10.{{b}}.0.1 255.255.255.0, no shutdown.'],
    },
    {
      id: 'reach',
      text: 'PC1 and PC2 reach each other',
      hints: ['Both PCs send traffic for the other LAN to their gateway.', 'R1 knows both LANs as soon as both ports have addresses.', 'Ping 10.{{b}}.0.10 from PC1 to check.'],
    },
  ],
  params: (r) => {
    const [a, b] = r.distinct(2, 1, 250);
    return { a, b };
  },
  tests: [
    { id: 'pc1-to-pc2', requirement: 'reach', points: 3, check: { kind: 'reach', params: { from: 'PC1', to: '10.{{b}}.0.10' } } },
    // Hidden on purpose: a behaviour test the learner does not see until Submit.
    { id: 'pc2-to-pc1', requirement: 'reach', points: 2, visibility: 'hidden', check: { kind: 'reach', params: { from: 'PC2', to: '10.{{a}}.0.10' } } },
    // Medium: configuration tests are hidden by default.
    { id: 'r1-gateway', requirement: 'gateway', points: 2, check: { kind: 'interfaceIp', params: { device: 'R1', port: 'GigabitEthernet0/1', address: '10.{{b}}.0.1/24' } } },
  ],
  solution:
    "PC2 sends everything outside its own /24 to 10.{{b}}.0.1, so that has to be R1's address on the port PC2 is plugged into. Once both ports have addresses, R1 has a connected route to each LAN and forwards between them; no static route is needed.",
  layout: net({ a: 1, b: 2 }).layout,
  start: (p) => net(p).topology,
  reference: (p) => net(p, { address: `10.${p.b}.0.1`, len: 24 }).topology,
  wrong: [
    (p) => net(p, { address: `10.${p.b}.0.254`, len: 24 }).topology, // right LAN, but not the gateway PC2 uses
    (p) => net(p, { address: `10.${p.b}.0.1`, len: 16 }).topology, // reaches, but the mask is wrong
  ],
};
