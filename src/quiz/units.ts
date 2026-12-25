// The six units of the course syllabus (docs/course.md), with the drills and
// open problems that practise each one. Public: this is a course outline,
// not an answer key.

import type { UnitId } from './types';

export interface Unit {
  id: UnitId;
  title: string;
  /** The syllabus in a few lines. */
  covers: string[];
  /** Drill kinds whose numericals belong to this unit (the quiz draws from those that run without the simulator). */
  drills: string[];
  /** Open and private problem slugs that practise this unit, in a suggested order. */
  problems: string[];
}

export const UNITS: readonly Unit[] = [
  {
    id: 1,
    title: 'How the Internet is built',
    covers: ['Network edge and core, ISPs', 'Packet vs circuit switching', 'Delay, loss and throughput', 'OSI and TCP/IP layers, encapsulation', 'Devices and topologies; cloud regions, zones and VPCs'],
    drills: ['delay', 'throughput'],
    problems: ['first-ping', 'unplugged', 'predict-local-or-remote'],
  },
  {
    id: 2,
    title: 'The application layer',
    covers: ['HTTP/1.1, HTTP/2, HTTP/3', 'Client-server vs peer-to-peer, REST', 'HTTPS, TLS handshake, certificates', 'DNS and its records', 'Caching and CDNs', 'SMTP, POP3, IMAP'],
    drills: [],
    problems: ['web-server-down', 'name-not-found', 'predict-ping-vs-port', 'game-night-lan'],
  },
  {
    id: 3,
    title: 'The transport layer',
    covers: ['Ports and multiplexing', 'UDP vs TCP, the three-way handshake', 'Go-Back-N and Selective Repeat', 'Flow control and congestion control (slow start, AIMD)', 'Load balancers, health checks, auto scaling'],
    drills: ['sliding-window', 'cwnd'],
    problems: ['acl-block-ssh'],
  },
  {
    id: 4,
    title: 'The network layer: addressing',
    covers: ['IPv4, classful vs CIDR, private ranges', 'Subnetting and subnet design', 'NAT, PAT and DHCP', 'Route tables, gateways', 'ICMP: ping and traceroute', 'IPv6'],
    drills: ['subnet-range', 'mask-cidr', 'same-subnet', 'ipv6-shorten'],
    problems: ['wrong-subnet', 'wrong-mask', 'missing-gateway', 'last-usable-host', 'dhcp-pool', 'pat-overload', 'publish-two-servers', 'plant-floor-three-faults', 'ipv6-first-address'],
  },
  {
    id: 5,
    title: 'Routing and security',
    covers: ['Link state (Dijkstra) and distance vector (Bellman-Ford)', 'RIP, OSPF, BGP', 'Stateful vs stateless firewalls; security groups vs network ACLs', 'Attacks: man in the middle, DNS spoofing, DDoS', 'VPNs, web application firewalls'],
    drills: ['dijkstra', 'distance-vector', 'longest-match'],
    problems: ['static-routes', 'default-route', 'rip-silent-router', 'ospf-three-routers', 'predict-longest-match', 'predict-acl-first-match', 'secure-the-edge'],
  },
  {
    id: 6,
    title: 'The link and physical layers',
    covers: ['MAC addresses, ARP, Ethernet, CSMA/CD', 'Wi-Fi (802.11), CSMA/CA, WPA2/3', 'Checksums and CRC', 'Media, encoding, Shannon capacity', 'Connecting networks: peering, transit gateways, VPN, dedicated links'],
    drills: ['mac-table', 'crc', 'shannon'],
    problems: ['first-vlan', 'wrong-vlan', 'trunk-between-switches', 'stp-root'],
  },
];

export const unitById = (id: number): Unit | undefined => UNITS.find((u) => u.id === id);
