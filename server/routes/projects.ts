// Playground projects on the account: create, list, open, update (name,
// network, star) and delete, for signed-in learners only. Guests save in
// their browser (src/storage/projectRepository.ts), as before; the client
// picks the store by sign-in (src/storage/remoteProjects.ts).
//
// Free-plan budget (D1: 500 MB per database, 100,000 written rows a day):
//   - PROJECT_LIMITS.perUser projects of at most PROJECT_LIMITS.bytes each,
//     so one learner holds at most ~1.6 MB; real networks are 3 to 20 KB.
//   - PROJECT_LIMITS.savesPerDay writes per project per UTC day: saving is a
//     button (Ctrl+S), not an autosave, so a person never meets the cap, and
//     a script cannot spend the site's daily write quota.
// The network is checked with the same deserialize() as file import, so the
// server never stores something the app cannot open.

import { Hono } from 'hono';
import { z } from 'zod';
import { deserialize } from '../../src/model/serialize';
import { requireUser } from '../auth';
import type { AppEnv } from '../env';
import { ApiError, newId, readJson } from '../http';

export const PROJECT_LIMITS = {
  perUser: 25,
  bytes: 64 * 1024,
  savesPerDay: 200,
} as const;

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  network: string;
  device_count: number;
  bytes: number;
  starred: number;
  created_at: number;
  updated_at: number;
  save_day: string;
  saves: number;
}

const SUMMARY = 'id, name, device_count, bytes, starred, created_at, updated_at';
const ID = /^[0-9a-f]{32}$/;
const name = z
  .string()
  .max(200)
  .transform((n) => n.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Untitled');

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function summary(r: Pick<ProjectRow, 'id' | 'name' | 'device_count' | 'bytes' | 'starred' | 'created_at' | 'updated_at'>) {
  return { id: r.id, name: r.name, deviceCount: r.device_count, bytes: r.bytes, starred: !!r.starred, createdAt: r.created_at, updatedAt: r.updated_at };
}

/** A valid network, within the size cap. Returns its byte length and device count. */
function checkNetwork(network: string) {
  const bytes = new TextEncoder().encode(network).length;
  if (bytes > PROJECT_LIMITS.bytes) throw new ApiError(413, 'project_too_large', `A saved project can be at most ${PROJECT_LIMITS.bytes / 1024} KB. Export it as a file instead.`);
  try {
    const file = deserialize(network);
    return { bytes, deviceCount: Object.keys(file.topology.devices).length };
  } catch (e) {
    throw new ApiError(400, 'bad_network', (e as Error).message);
  }
}

async function own(c: Parameters<typeof requireUser>[0], userId: string, id: string): Promise<ProjectRow> {
  if (!ID.test(id)) throw new ApiError(404, 'not_found', 'No such project.');
  const row = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').bind(id, userId).first<ProjectRow>();
  if (!row) throw new ApiError(404, 'not_found', 'No such project.');
  return row;
}

const bodyMax = PROJECT_LIMITS.bytes + 2048;

export const projectRoutes = new Hono<AppEnv>()
  .get('/me/projects', async (c) => {
    const user = requireUser(c);
    const { results } = await c.env.DB.prepare(`SELECT ${SUMMARY} FROM projects WHERE user_id = ? ORDER BY updated_at DESC`).bind(user.id).all<ProjectRow>();
    return c.json({ projects: results.map(summary), limits: PROJECT_LIMITS });
  })

  .get('/me/projects/:id', async (c) => {
    const user = requireUser(c);
    const row = await own(c, user.id, c.req.param('id'));
    return c.json({ project: { ...summary(row), network: row.network } });
  })

  .post('/me/projects', async (c) => {
    const user = requireUser(c);
    const body = await readJson(c, z.object({ name, network: z.string(), starred: z.boolean().optional() }).strict(), bodyMax);
    const { bytes, deviceCount } = checkNetwork(body.network);
    const db = c.env.DB;
    const n = await db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(user.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= PROJECT_LIMITS.perUser) throw new ApiError(409, 'too_many_projects', `You can keep ${PROJECT_LIMITS.perUser} projects on your account. Delete one, or export it as a file.`);
    const now = c.var.deps.now();
    const id = newId(c);
    await db
      .prepare('INSERT INTO projects (id, user_id, name, network, device_count, bytes, starred, created_at, updated_at, save_day, saves) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)')
      .bind(id, user.id, body.name, body.network, deviceCount, bytes, body.starred ? 1 : 0, now, now, day(now))
      .run();
    return c.json({ project: summary({ id, name: body.name, device_count: deviceCount, bytes, starred: body.starred ? 1 : 0, created_at: now, updated_at: now }) }, 201);
  })

  /** Any of name, network and starred. Renaming and starring count as saves too (each is one write). */
  .put('/me/projects/:id', async (c) => {
    const user = requireUser(c);
    const row = await own(c, user.id, c.req.param('id'));
    const body = await readJson(c, z.object({ name: name.optional(), network: z.string().optional(), starred: z.boolean().optional() }).strict(), bodyMax);
    const now = c.var.deps.now();
    const today = day(now);
    const saves = row.save_day === today ? row.saves : 0;
    if (saves >= PROJECT_LIMITS.savesPerDay) throw new ApiError(429, 'too_many_saves', `This project was saved ${PROJECT_LIMITS.savesPerDay} times today. Saving opens again at 00:00 UTC.`);
    const net = body.network !== undefined ? { network: body.network, ...checkNetwork(body.network) } : { network: row.network, bytes: row.bytes, deviceCount: row.device_count };
    const next = { ...row, name: body.name ?? row.name, starred: body.starred === undefined ? row.starred : body.starred ? 1 : 0, network: net.network, bytes: net.bytes, device_count: net.deviceCount, updated_at: body.network !== undefined || body.name !== undefined ? now : row.updated_at };
    await c.env.DB.prepare('UPDATE projects SET name = ?, network = ?, device_count = ?, bytes = ?, starred = ?, updated_at = ?, save_day = ?, saves = ? WHERE id = ?')
      .bind(next.name, next.network, next.device_count, next.bytes, next.starred, next.updated_at, today, saves + 1, row.id)
      .run();
    return c.json({ project: summary(next) });
  })

  .delete('/me/projects/:id', async (c) => {
    const user = requireUser(c);
    const row = await own(c, user.id, c.req.param('id'));
    await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(row.id).run();
    return c.body(null, 204);
  });
