// Projects for a signed-in learner: on the account (cloud, server/routes/
// projects.ts), with this browser as the fallback.
//
//   - New projects go to the account. If the cloud cannot take them (no
//     server reachable, or a server without the projects table yet, i.e.
//     any 5xx, 404 or offline), they are saved in this browser instead and
//     the save says so (`where: 'browser'`). Nothing is ever lost.
//   - The list shows both: account projects and the ones in this browser
//     (saved as a guest, or as a fallback), each marked where it lives.
//   - Ids tell them apart: the server's are 32 hex characters, the browser's
//     are 12-character nanoids. So open, rename, star and delete go to the
//     right place without asking.
//   - After sign-in, moveBrowserProjects() moves this browser's projects to
//     the account by itself (Kavya's rule): copy to the cloud first, delete
//     the browser copy only once the cloud has it. A project the cloud
//     can't take (over the 25 cap, too large, cloud not there) stays in the
//     browser, still listed, and is tried again at the next sign-in.
//   - Refusals that are the learner's to fix (too many projects, too large,
//     too many saves today) are shown, not hidden by a fallback.
//
// Same ProjectRepository interface as the browser store, so no UI changes.

import { api, ApiError } from '../api/client';
import { deserialize, serialize, type NetworkyFile } from '../model/serialize';
import type { Project, ProjectRepository, ProjectSummary } from './projectRepository';

interface ServerSummary {
  id: string;
  name: string;
  deviceCount: number;
  starred: boolean;
  updatedAt: number;
}

const ACCOUNT_ID = /^[0-9a-f]{32}$/;
export const isAccountId = (id: string) => ACCOUNT_ID.test(id);

const fromServer = (p: ServerSummary): ProjectSummary => ({ id: p.id, name: p.name, deviceCount: p.deviceCount, starred: p.starred, updatedAt: p.updatedAt, where: 'account' });
const inBrowser = (p: ProjectSummary): ProjectSummary => ({ ...p, where: 'browser' });

/** The cloud is not there (as opposed to refusing): fall back to this browser. */
const unavailable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 404 || e.status >= 500 || e.code === 'no_api');

export class AccountRepository implements ProjectRepository {
  constructor(private readonly browser: ProjectRepository) {}

  async list() {
    const local = (await this.browser.list()).map(inBrowser);
    try {
      const { projects } = await api<{ projects: ServerSummary[] }>('GET', '/me/projects');
      return [...projects.map(fromServer), ...local].sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (e) {
      if (unavailable(e)) return local;
      throw e;
    }
  }

  async get(id: string): Promise<Project | null> {
    if (!isAccountId(id)) {
      const p = await this.browser.get(id);
      return p && { ...p, where: 'browser' };
    }
    try {
      const { project } = await api<{ project: ServerSummary & { network: string } }>('GET', `/me/projects/${id}`);
      let file: NetworkyFile;
      try {
        file = deserialize(project.network);
      } catch {
        return null; // never trust a damaged copy, wherever it came from
      }
      return { ...fromServer(project), file };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }

  async save(input: { id?: string; name: string; file: NetworkyFile; starred?: boolean }) {
    // A project that lives in this browser stays there until it is moved.
    if (input.id && !isAccountId(input.id)) return inBrowser(await this.browser.save(input));
    const network = serialize(input.file);
    try {
      if (input.id) {
        try {
          return fromServer((await api<{ project: ServerSummary }>('PUT', `/me/projects/${input.id}`, { name: input.name, network })).project);
        } catch (e) {
          // Deleted on another device meanwhile: save it as a new project.
          if (!(e instanceof ApiError && e.code === 'not_found')) throw e;
        }
      }
      return fromServer((await api<{ project: ServerSummary }>('POST', '/me/projects', { name: input.name, network, starred: input.starred })).project);
    } catch (e) {
      if (!unavailable(e)) throw e;
      return inBrowser(await this.browser.save({ ...input, id: undefined }));
    }
  }

  async rename(id: string, name: string) {
    if (!isAccountId(id)) return this.browser.rename(id, name);
    await api('PUT', `/me/projects/${id}`, { name });
  }

  async setStarred(id: string, starred: boolean) {
    if (!isAccountId(id)) return this.browser.setStarred(id, starred);
    await api('PUT', `/me/projects/${id}`, { starred });
  }

  async delete(id: string) {
    if (!isAccountId(id)) return this.browser.delete(id);
    await api('DELETE', `/me/projects/${id}`);
  }
}

export interface MoveResult {
  /** browser id -> account id, for each project moved. */
  moved: Map<string, string>;
  /** Projects still in this browser because the account couldn't take them. */
  left: number;
}

/**
 * Moves this browser's projects to the account, newest first, so that the
 * ones a learner touched last win if the account is near its cap.
 *
 * Safe to run again at any point: a project is deleted from the browser only
 * after the server answered 201, and `done` remembers what was already copied
 * so a reload between the two steps can't make a second copy in the cloud.
 */
export async function moveBrowserProjects(browser: ProjectRepository, done: MovedLog = localMovedLog()): Promise<MoveResult> {
  const moved = new Map<string, string>();
  const local = await browser.list();
  let left = 0;
  let stop = false;
  for (const summary of local) {
    if (stop) {
      left++;
      continue;
    }
    const already = done.get(summary.id);
    if (already) {
      await browser.delete(summary.id);
      done.forget(summary.id);
      moved.set(summary.id, already);
      continue;
    }
    const p = await browser.get(summary.id);
    if (!p) continue; // damaged entry: leave it, the browser store skips it too
    try {
      const { project } = await api<{ project: ServerSummary }>('POST', '/me/projects', { name: p.name, network: serialize(p.file), starred: p.starred });
      done.set(summary.id, project.id);
      await browser.delete(summary.id);
      done.forget(summary.id);
      moved.set(summary.id, project.id);
    } catch (e) {
      left++;
      // Account full, or the cloud is not there: the rest would fail the same way.
      if (unavailable(e) || (e instanceof ApiError && e.code === 'too_many_projects')) stop = true;
      else if (!(e instanceof ApiError)) throw e;
      // Any other refusal (e.g. too large) is about this one project only.
    }
  }
  return { moved, left };
}

/** What has been copied to the cloud but not yet deleted from the browser. */
export interface MovedLog {
  get(browserId: string): string | undefined;
  set(browserId: string, accountId: string): void;
  forget(browserId: string): void;
}

const MOVED_KEY = 'networky:moving-projects';

export function localMovedLog(): MovedLog {
  const read = (): Record<string, string> => {
    try {
      const v = JSON.parse(localStorage.getItem(MOVED_KEY) ?? '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  };
  const write = (v: Record<string, string>) => {
    try {
      if (Object.keys(v).length) localStorage.setItem(MOVED_KEY, JSON.stringify(v));
      else localStorage.removeItem(MOVED_KEY);
    } catch {
      /* storage blocked: the move still works, only without crash safety */
    }
  };
  return {
    get: (id) => {
      const v = read()[id];
      return typeof v === 'string' && isAccountId(v) ? v : undefined;
    },
    set: (id, accountId) => write({ ...read(), [id]: accountId }),
    forget: (id) => {
      const v = read();
      delete v[id];
      write(v);
    },
  };
}

export function memoryMovedLog(): MovedLog {
  const m = new Map<string, string>();
  return { get: (id) => m.get(id), set: (id, v) => void m.set(id, v), forget: (id) => void m.delete(id) };
}
