i want to build a project where people can simulate and study computer networks a drag drop based devices , routes, hubs and all 7 layerered devices to be used to create a custom network and connect them with differetn suitable cables as required, i also want each device or sever to be used as a sperate device like terminal , web ui and learn and try out all concepts of computer netwrok where we can also replicate aws vpcs, dns, rips, routing, i will send you the exact goal and feature list later lets ideate on how it can be done you can refer to newton packet tracer for referenceBuilt by Kavya and Hridyansh

---

## Phase 1: network builder (done)

Build a network on a canvas, configure each device, save it and load it back. There is no packet simulation yet (that is phase 2).

### Run it

```bash
npm install
npm ci --prefix landing   # once: the build includes the landing page
npm run dev        # http://localhost:5173 (the app only; no front door in dev)
npm test           # all unit, UI and server tests (see Tests below)
npm run build      # type-check + production build, landing page at dist/welcome/
```

### How to use

- Drag a device from the left palette onto the canvas, or click a tile to drop it in the middle.
- Pick a cable type in the toolbar, then drag from one port dot to another. Impossible cables are refused with the reason.
- Click a device to edit its hostname, interface IPs (`10.0.0.1/24` or `10.0.0.1 255.255.255.0`), gateway (PC and server) and static routes (router).
- The issues bar lists config mistakes live; click one to jump to the device.
- `Delete` removes the selection, `Ctrl+Z` / `Ctrl+Shift+Z` undo and redo, Save and Load use a `.networky.json` file.

### Layout

```
src/model/   pure TypeScript: types, catalog, ops, ip, validate, serialize (+ tests). No React.
src/store/   Zustand store: current topology + layout + undo history
src/ui/      React components; React Flow nodes and edges are derived from the model
```

The model never imports from `store/` or `ui/`. Keep it that way: the phase 2 engine and later exporters read the model directly.


## Phase 2: packet engine (done)

Ping between devices and watch every frame move, one cable per step.

- Labs (Projects → Sample labs, or Learn) load ready-made networks.
- Switch the top bar to **Simulation**, send a ping from the bottom panel, then **Step** (one hop) or **Play**. Envelopes on the cables are frames, coloured by protocol (see the legend). Click a row in the event list to open the frame by OSI layer.
- `tracert` in a host's Command Prompt (or `traceroute` in a router's CLI) lists every router on the path.
- The **Tables** tab shows what a device has *learned*: ARP cache, MAC address table, routing table and more.
- Editing the network restarts every device (tables cleared). Moving devices does not.

What the engine models: hub repeating, switch MAC learning / flooding / filtering, NIC MAC filtering, ARP request/reply and caching, IPv4 + ICMP echo, host gateway logic, connected and static routes with longest-prefix match, TTL and time-exceeded, destination unreachable, point-to-point serial links, broadcast storms from switching loops.

Phase 3 added VLANs, STP, dynamic routing, DHCP, NAT, ACLs, IPv6, TCP and a CLI (below). Still not modelled: collisions on hubs.

```
src/engine/  packets.ts (frame formats) · routing.ts (routing table + LPM) · simulation.ts (the engine) · traceroute.ts
```

The engine imports the model and nothing from React. `src/engine/simulation.test.ts` is the best place to see it work.


## Phase 3: protocols, CLI and the new interface (done)

### What you can do

- **Front door:** like LeetCode, the bare address shows the landing page (`landing/`, built into the site at `/welcome/`) to visitors who are not signed in and the problems to signed-in learners. Any other address (`/problems`, `/lab/<id>`, ...) always opens the app. See [landing/README.md](landing/README.md).
- **Addresses:** real paths (`/problems/<slug>`), so search engines can index every problem. `npm run build` prerenders a page per problem with its title and statement (`scripts/prerender.mjs`); set `SITE_URL` (https) to add `sitemap.xml` and canonical links. Old `/#/...` links still work: the app moves them to the path.
- **Pages:** Problems (the app's default page at `/`), Projects (saved networks with thumbnails, star, rename, export, delete, plus sample labs; on your account when signed in, with this browser as the fallback, otherwise in this browser; a guest's projects move to the account by themselves after sign-in), Learn (10 labs filtered by level and topic, each with exercises), and the Workspace.
- **Lab links:** `/lab/<id>` opens a fresh, unsaved copy of a sample lab in the workspace (ids are the `id` field in `src/model/examples.ts`, e.g. `/lab/ospf-cheapest-path`). An unknown id goes to Learn; unsaved work is never replaced without asking.
- **Workspace:** device palette and a topology outline on the left, the canvas in the middle, an inspector on the right, and a bottom panel with results, the event list, configuration issues and lab exercises.
- **Device window:** double-click a device.
  - PC and laptop: **Desktop** (IP Configuration, Command Prompt, Web Browser, Email, Messaging and FTP Client) and **Config** (IP mode DHCP/static, address, subnet mask, MAC, status, IPv6 with SLAAC, gateways, DNS server).
  - Server: the same, plus a **DHCP Server** app and a **Services** tab (HTTP pages, DNS records, mail domain and accounts, FTP accounts and files).
  - Router and switch: **Config**, **CLI** and **Tables**.
  - Hub: **Config** only.
- **CLI:** IOS-style modes (`>`, `#`, `(config)#`, `(config-if)#`, router, DHCP pool and named-ACL modes), unique-prefix abbreviations (`conf t`, `sh ip int br`), output filters after `show` (`sh run | include ip`, `| exclude`, `| begin`), `?` help, Tab completion, `no` and `do`, `interface range` (`int range fa0/1 - 4, g0/1`: each interface command runs on every port, errors are tagged with the port), a caret under invalid input, and IOS's own refusals for a router port given its subnet's network or broadcast address or a subnet that overlaps another port. `show running-config` is generated from the model.
- **Realtime / Simulation:** Realtime is the converged network, where everything answers at once. Simulation moves frames one hop per step. **Watch boot** replays STP, RIP/OSPF and DHCP starting up.
- **Light and dark themes.** Every colour lives in `src/theme/tokens.css`.

### Protocols

| Protocol | Where | What is modelled |
|---|---|---|
| VLANs, 802.1Q | engine core + switch | access and trunk ports, native VLAN, allowed lists, router-on-a-stick subinterfaces |
| STP | `plugins/stp.ts` | root election by priority then MAC, root/designated/alternate ports, blocking shown as amber port lights |
| DHCP | `plugins/dhcp.ts` | DORA, pools with excluded addresses, default router and DNS, relay through `ip helper-address` |
| ACL | `plugins/acl.ts` | standard and extended, numbered and named, in/out per interface, implicit deny, hit counters |
| NAT | `plugins/nat.ts` | static NAT and PAT (overload) with a translation table |
| RIP | `plugins/rip.ts` | RIPv2, hop count, split horizon, 16 = unreachable |
| OSPF | `plugins/ospf.ts` | hellos, neighbours, LSAs, Dijkstra, cost = 100 Mbps ÷ bandwidth, `ip ospf cost` |
| IPv6 | `plugins/ipv6.ts` | link-local (EUI-64), NDP neighbour discovery, SLAAC, ICMPv6, static routes |
| TCP | `plugins/tcp.ts` | connection tests: SYN, SYN-ACK or RST, through ACLs and NAT |
| HTTP, DNS, SMTP, POP3, FTP, chat | `plugins/apps/` | one request and reply per exchange, over the same TCP/UDP path, so ACLs, NAT and unreachable routes apply |

Route preference follows administrative distance: connected 0, static 1, OSPF 110, RIP 120.

### Where Networky is simpler than real IOS / Packet Tracer

These are deliberate. Each one keeps the model small enough to read.
- STP: one tree for all VLANs (not per-VLAN), and ports go straight to forwarding or blocking with no listening or learning timers.
- OSPF: a single area with no DR/BDR election. The process id always shows as 1.
- RIP sends triggered updates only, with no 30-second timer and no hold-down.
- DHCP leases never expire.
- NAT translates ICMP by echo id.
- No DTP: trunks are set explicitly.
- No hub collisions.
- Simulated time: one tick is one hop, shown as 1 ms.

### Architecture

```
model/    pure data + ops (no React). Every edit is an op that returns a new Topology or throws.
engine/   Simulation (the clock) + EnginePlugin hooks. Each protocol is one plugin in engine/plugins/.
cli/      IOS command registry, show commands, running-config, host command prompt
inspect/  tables (show commands as data) and PDU details by OSI layer
interop/  importers and exporters: Cisco IOS config in/out, Terraform for AWS, Networky JSON
storage/  ProjectRepository interface: IndexedDB in the browser, memory in tests
store/    Zustand stores: topology (+ undo), simulation, terminals, project, UI
ui/       React: workspace components, device window, Desktop app registry (ui/apps)
pages/    Problems, Projects, Learn, Workspace (hash router in app/router.ts)
```

Dependencies only point down the list: the model knows nothing above it, and the engine knows nothing about React. The CLI and the forms call the **same** model ops, so they can never disagree.

### Adding a protocol

1. Create `src/engine/plugins/<name>.ts` exporting an `EnginePlugin`. Keep its state in `sim.state('<name>', init)`, and only use the `SimApi` it is given.
2. Use the hooks you need (all optional, see `src/engine/plugin.ts`): `boot` and `onIdle`; `handleFrame` / `handleSwitchFrame` / `portForwards` for layer 2; `ipv4Ingress` / `ipv4Egress` to filter or rewrite packets; `routes`, `ipv4Of`, `gatewayOf`, `deliverIpv4`, `startProbe`; `tag`, `describe` and `portStatus` for what the UI shows.
3. Add it to `DEFAULT_PLUGINS` in `src/engine/plugins/index.ts`. Removing it from that list removes the feature. `plugins/__tests__/modularity.test.ts` checks that the rest still works.
4. Add its config to `model/types.ts`, an op to `model/ops.ts`, a strict schema to `model/serialize.ts`, and CLI commands to `cli/ios.ts`.

### Adding a Desktop app

Add an entry to `HOST_APPS` in `src/ui/apps/index.ts`: `{ id, title, icon, kinds, Component }`. The device window shows a tile for it on every device whose kind is listed. Nothing else changes.

Apps send traffic through `runApp` (`src/apps/diskStore.ts`). In Simulation mode on an idle network, the exchange runs on the visible network and is then replayed hop by hop on the cables and in the event list (`src/store/replay.ts`), so a page load animates like a ping. One click can chain exchanges (DNS, then HTTP), which is why apps replay instead of stepping live. If other packets are still moving, the app runs instantly and the event list says why.

### Security

- Opened files are untrusted. `deserialize` rejects files over 2 MB, enforces count limits, and runs strict Zod schemas (unknown keys are refused). A JSON reviver blocks `__proto__`, `constructor` and `prototype` keys, which prevents prototype pollution.
- Saved projects are stored as text and re-validated on every load.
- The production build ships a Content-Security-Policy that allows requests only to its own server (`connect-src 'self'`, the /api of phase 6) and no inline scripts. Set `frame-ancestors` as an HTTP header when deploying. Zod runs in jitless mode (`src/zodConfig.ts`, the first import in `main.tsx`), so the policy never needs `'unsafe-eval'`.
- Terminal input is capped at 512 characters per line and scrollback at 2000 lines.
- Web pages served by a simulated server are never given to the real browser as HTML. `apps/html.ts` parses them into an allow-list of tags (no attributes except a checked `href`), and React renders that tree as text. No `innerHTML` anywhere.
- Passwords in mail and FTP accounts are stored in plain text on purpose, so you can watch them cross the wire, which is exactly why plain FTP and POP3 are unsafe.

## Phase 4: import and export (done)

**Export** (top bar, Export) shows a live preview of the file before you download or copy it:

| Format | File | What is in it |
|---|---|---|
| Networky project | `<name>.networky.json` | Everything. Open it again with Open. |
| Cisco IOS configuration | `<name>-cisco.txt` | The running-config of every router and switch, ready to paste after `configure terminal`. Cables and end devices are listed as `!` comments. |
| Terraform for an AWS VPC | `<name>-aws.tf` | The network translated into AWS resources. Review it, then run `terraform init / plan / apply` yourself. |

**Import** (top bar, Import) takes a pasted or chosen `show running-config` from one or more devices. Each `hostname` line starts a device; a device that does not exist yet is created. The report updates as you type and shows exactly what Apply will do: which devices, which lines failed and why, and what was skipped. **Merge** adds to the existing config (like `copy tftp running-config`); **Replace** resets each listed device first and keeps its cables. Either way it is one undo step.

### How the Terraform translation works

AWS is not a router you configure; it is a set of managed resources. So the exporter translates meaning, not commands, and lists everything it could not translate in the file header and in the dialog.

| In Networky | In AWS |
|---|---|
| The LAN behind a router interface (or a VLAN subinterface) | `aws_subnet` in one `aws_vpc`; the VPC CIDR is the smallest block that covers them, extra /16s become secondary CIDR blocks |
| A link between two routers only | Nothing: the VPC router already knows every subnet. Static routes, RIP and OSPF are not exported |
| Switches, hubs, VLANs, STP | Nothing: AWS runs layer 2 for you |
| PAT (`ip nat inside source ... overload`) | Internet gateway + Elastic IP + NAT gateway in a new public subnet, and a private route table for the inside LANs |
| An ACL applied `in` on a LAN interface | That subnet's network ACL **egress** rules (traffic leaving the subnet), in order |
| An ACL applied `out` | **ingress** rules |
| DHCP pool `dns-server` | `aws_vpc_dhcp_options` |
| PCs, laptops, servers | `aws_instance`, off unless `create_instances = true` (they cost money) |

Rules AWS cannot express are reported, not guessed: an ACL line that matches only part of a subnet (that is a security group's job), addresses AWS reserves (the first four and the last of each subnet), and mixing two RFC 1918 blocks in one VPC.

### Import safety

- Limits: 200 KB, 5000 lines, 512 characters per line, 50 devices. Text with control characters is refused.
- Lines are replayed through the **same** CLI as the terminal, in an offline mode where `ping`, `traceroute` and other exec commands cannot run.
- Passwords, secrets, `username`, `enable secret`, SNMP communities and keys are never imported. Banners, `line`, `clock` and other commands Networky does not model are listed as skipped.
- Nothing changes until you press Apply. The text is never stored or sent anywhere.
- Every string written into Terraform goes through `hclString` (`src/interop/hcl.ts`), which escapes `${` and `%{`. A device or project named `${file("~/.aws/credentials")}` stays a harmless string instead of becoming an expression `terraform plan` would run.
- Networky never contacts AWS and never sees credentials. You run Terraform on your own machine.

### Adding an exporter

Write a function from `{ topology, layout, name }` to `{ fileName, mime, text, notes }` (see `src/interop/types.ts`) and add it to `EXPORTERS` in `src/interop/index.ts`. The Export dialog lists it, previews it and downloads it. Exporters are pure TypeScript with no React or DOM, so they are easy to test.

## Phase 5: problems

Networky is becoming a LeetCode-style place to learn computer networks, with the simulator built in.

- **Problems** (`/problems`): 36 so far (15 easy, 14 medium, 7 hard) across IP addressing, switching, VLANs, routing, DHCP and DNS, applications, NAT and ACLs, and IPv6. Each one is a start network plus test cases. Fix or configure the network in the normal workspace, press **Run** for the visible tests (free, changes nothing) or **Submit** for all of them, hidden ones included.
- **Tests fade with difficulty**: easy shows every test, medium hides the configuration checks, hard hides almost everything. Hard problems are randomized, so every attempt is a different network.
- **Predict problems** give you a finished network and ask what a ping or connection will do. You answer before testing anything; the ping panel only appears once every answer is in. Each answer is final and shows the reason, then **Show me** replays it. The right answer is whatever the simulation does, never a stored value.
- **Hints** go from the idea to the exact command, three per requirement, each costing 25% of that requirement's points. The **solution** unlocks after solving or three failed submits.
- **Show me** replays a failed test's traffic in Simulation mode so you can watch where it dies.
- **XP and levels**: easy 10, medium 20, hard 40 XP, scaled by your best hinted score, once per problem (for a predict problem: by the share you got right on your first attempt). As a guest it is saved in this browser; signed in, it comes from the server (phase 6).
- **Learn** (`/learn`) groups problems into stage-wise tracks; **Playground** (`/playground`) is the free workspace.

Grading runs in a Web Worker with a timeout (`src/grading/gradeClient.ts`), so a looping network never freezes the page. Problems live in `src/problems/catalog/`, one module each, and CI checks every one: the start network must fail, the reference must score 100%, every planted wrong solution must fail (randomized problems on 25 seeds), and for every problem solved on a router or switch the commands its hints quote are typed into the CLI and must pass all tests (`cliSolutions.test.ts`). Progress is stored in its own IndexedDB database and validated on every read. Design and reasons: `docs/grading.md`. Adding a problem: `docs/problems.md`. Features drawn in mockups but not built yet: `docs/deferred.md`.

## Phase 6: accounts, server judge, leaderboard

Sign in with GitHub and your progress lives in an account, on any device, and counts on the leaderboard. The rule behind it: **the server never takes the browser's word for a solve.** Run still grades in the browser; Submit sends the network and the server grades it again with the same pure engine, then rebuilds your XP and counts from its own records.

- **Server judge** (`server/`, Hono on Cloudflare Pages Functions, D1): submits, hints, predict answers, the solution and restarts all go through it. Randomized problems get their seed from the server. Hidden test results come back without details.
- **Leaderboard** (`/leaderboard`): all time and this week, ranked by XP, ties to whoever got there first.
- **Problems page**: acceptance rate per problem (once 20 learners tried) and the total number of solves.
- **Submission history** on each problem, and an **account menu** with XP, solved and rank.
- **One-time import** of the progress saved in this browser: saved networks are graded again, and only those that pass count.
- **Deterministic grading**: seeded ids and MACs, and a work budget instead of a clock, so the browser and the server always agree (`ENGINE_VERSION` 2).
- **Submit needs an account** where sign-in is set up, like LeetCode: guests can open every problem, use hints and Run for free; Submit asks them to sign in, and a guest has no records (no solves, XP or progress shown) until then. Copies without a server (or without sign-in) work exactly as in phase 5.

Free plans only. `npm run dev` runs the app and the API together with a local SQLite file and a "Dev sign in" box. Design, threat model and API: `docs/judge.md`. Problems written from now on are private, kept in a separate private repo and graded only on the server: `docs/private-content.md`. One-time production setup (D1, GitHub OAuth app, secrets): `docs/server-setup.md`.

## Phase 7: drills and profiles

- **Drills** (`/drills`): seven kinds of short, generated questions (subnet ranges, masks and prefixes, same subnet or not, longest prefix match, MAC learning, IPv6 notation, and "will it reach?" over a generated switched network, answered by the simulator). Sets of 10; three right in a row moves you up a level, two wrong moves you down. Every set is reproducible from its link. Where accounts exist, drills need sign-in.
- **Practice XP**: signed in, each right answer earns its level in XP, at most 30 a day (UTC). It counts on the weekly board, not on the all-time board or your level. The server draws each set's seed and replays the answers itself.
- **Profiles** (`/u/<handle>`, linked from the leaderboard and the account menu): XP, rank, solved problems by difficulty and topic, and an activity calendar by day. The owner also sees a private half (hints, failed submits, acceptance, XP per week, drill practice) and can hide the profile.
- **Smaller storage**: the judge keeps one passing network per problem and drops failing networks once an attempt passes (the free database holds 500 MB).

Design, privacy rules, the measured free-plan budget and how to add a drill kind: `docs/profiles-and-drills.md`. Run `migrations/0002_phase7.sql` on D1 before deploying (`docs/server-setup.md`).

## Phase 8: AI tutor and contests

- **AI tutor** (Tutor tab on a problem page, signed in): ask about the problem you are on, 5 questions a day. It sees the statement, your network and your visible test results, never the solution or hidden tests, and it points you at evidence instead of writing the configuration. Runs on Workers AI's free allowance with a daily cap for the whole site. Off on predict problems and inside contests.
- **Contests** (`/contests`): a few problems against the clock, graded on the server. Points by difficulty times your best score; ties broken by penalty minutes (time to your best submit plus 5 per submit before it). Randomized problems give every entrant their own network. After a contest ends you can enter it as a virtual contest on the same board. While your time runs, practice hints, solutions and the tutor are locked for those problems. Contest submits give no XP.

Design, the free-plan budget, the fairness limits on public problems and how to add a contest: `docs/tutor-and-contests.md`. Run `migrations/0003_phase8.sql` on D1 before deploying, and add the `AI` binding for the tutor (`docs/server-setup.md`).

## Tests

`npm test` runs about 820 tests:
- model ops, validation and serialization, including the security cases;
- every protocol plugin and a modularity check;
- every lab exercise, booted and run;
- the CLI;
- UI tests (jsdom) that type into a device's terminal and fill in the device window the way a user would.
- grading: every check plugin, determinism, every catalog problem's quality bar, hints, XP, saved progress (including tampered rows), the grader worker's timeout;
- drills: every kind on every level against an independent oracle, the engine-backed kind against its own explanations, strict answer parsing, the level rule;
- the server: sign-in and sessions, CSRF and origin checks, the judge (re-grading, idempotent submits, rate limits, redaction, seeds), the one-time import, leaderboards, cache rebuild idempotence, drill sets and the practice XP cap, profiles (nothing private in the public answer, hidden profiles), what networks are kept, the tutor (what the model may see, the daily caps, giving a question back on failure), contests (windows, seeds per entrant, scoring, practice locks, the board), and the real client stores driven against the real API (`server/__tests__/`);
- import/export: every lab round-trips through Cisco export and import with no errors, every lab exports to well-formed Terraform, and the HCL injection cases. In CI, the `terraform` job also runs the real `terraform fmt -check` and `terraform validate` on every lab's export (see `docs/ci-cd.md`).
