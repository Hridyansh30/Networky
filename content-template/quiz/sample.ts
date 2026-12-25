// SAMPLE MCQs: they show the format and let the tests run. Everything in
// content-template/ is public, so these answers are not secret. Write the
// real banks in the private content repo (docs/private-content.md).
//
// pool: 'test' marks a test-only question. Practice never shows those, so a
// learner's first test is questions they have not seen answered.

import type { McqItem } from '../../src/quiz/types';

export const SAMPLE_MCQS: readonly McqItem[] = [
  {
    id: 'sample-u1-packet-switching',
    unit: 1,
    prompt: 'Two hosts exchange data over a packet-switched network. What happens to a link\'s capacity while neither host is sending?',
    choices: ['Other traffic can use it', 'It stays reserved for the two hosts', 'It is released only when the call is hung up', 'It is divided into fixed time slots for each host'],
    answer: 0,
    explanation: 'Packet switching shares links on demand: capacity nobody is using right now is free for any other packet. Reserving capacity for the whole conversation, used or not, is what circuit switching does.',
  },
  {
    id: 'sample-u1-encapsulation',
    unit: 1,
    prompt: 'A web request leaves a laptop. Which header is added to it last, just before it goes onto the wire?',
    choices: ['The Ethernet frame header', 'The TCP segment header', 'The IP packet header', 'The HTTP request header'],
    answer: 0,
    explanation: 'Encapsulation goes down the stack: HTTP data gets a TCP header, that segment gets an IP header, and that packet gets a link-layer header, the outermost one, last.',
  },
  {
    id: 'sample-u2-dns-transport',
    unit: 2,
    prompt: 'A typical DNS lookup for a short answer is carried by which transport protocol, on which port?',
    choices: ['UDP port 53', 'TCP port 80', 'UDP port 67', 'TCP port 443'],
    answer: 0,
    explanation: 'Ordinary DNS queries use UDP port 53: one small question, one small answer, no handshake needed. TCP port 53 is used for large answers and zone transfers. Port 67 is DHCP.',
  },
  {
    id: 'sample-u1-propagation',
    unit: 1,
    pool: 'test',
    prompt: 'What does the propagation delay of a link depend on?',
    choices: ['Its length and the signal speed in the medium', 'The packet size and the link bandwidth', 'How many packets are queued ahead', 'How fast the router processes headers'],
    answer: 0,
    explanation: 'Propagation delay is distance over propagation speed. Packet size over bandwidth is the transmission delay, a different part of the total.',
  },
  {
    id: 'sample-u1-bottleneck',
    unit: 1,
    pool: 'test',
    prompt: 'A file crosses links of 10 Mbps, 2 Mbps and 50 Mbps in series with no other traffic. What is the end-to-end throughput?',
    choices: ['2 Mbps', '62 Mbps', '50 Mbps', '10 Mbps'],
    answer: 0,
    explanation: 'The slowest link on the path, the bottleneck, sets the throughput. Adding or averaging the rates is the usual mistake.',
  },
  {
    id: 'sample-u2-status-304',
    unit: 2,
    pool: 'test',
    prompt: 'A browser sends a conditional GET and gets status 304 back. What does it do next?',
    choices: ['Uses the copy it already has cached', 'Downloads the full object again', 'Shows an error page', 'Tries another server'],
    answer: 0,
    explanation: '304 Not Modified means the cached version is still current, so the server sends no body and the browser shows its own copy.',
  },
];
