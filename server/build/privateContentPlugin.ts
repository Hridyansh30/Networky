// Swaps server/privateContent.ts (empty in the public repo) for the private
// content pack's server.ts. Used by the worker build (vite.worker.config.ts)
// and by `npm run test:private` (vitest.private.config.ts). Never by the web
// build: the web app only ever gets the public half of a private problem,
// from the server (src/problems/publicHalf.ts). scripts/check-bundle.mjs
// checks that the pack's marker stays out of the web bundle.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Where the content repo is checked out, relative to the networky folder (gitignored). */
export const DEFAULT_CONTENT_DIR = '.private-content';

/** The pack's server.ts, or null when no pack is configured. Throws when one is configured but missing. */
export function privateContentEntry(dir: string | undefined, root: string): string | null {
  if (!dir) return null;
  const entry = resolve(root, dir, 'server.ts');
  if (!existsSync(entry)) throw new Error(`NETWORKY_PRIVATE_CONTENT is set but ${entry} does not exist`);
  return entry;
}

export function privateContent(dir: string | undefined, root: string): Plugin | null {
  const entry = privateContentEntry(dir, root);
  if (!entry) return null;
  const stub = resolve(root, 'server/privateContent.ts');
  return {
    name: 'networky-private-content',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !source.endsWith('privateContent')) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      return r?.id === stub ? entry : null;
    },
  };
}
