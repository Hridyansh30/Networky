// `npm run test:private`: the private content pack's own tests, plus the
// server tests, with the pack swapped in for server/privateContent.ts.
//
// The pack is at NETWORKY_PRIVATE_CONTENT, or .private-content (gitignored)
// by default: clone the private content repo there (docs/private-content.md).
import { mergeConfig } from 'vitest/config';
import base from './vite.config';
import { DEFAULT_CONTENT_DIR, privateContent } from './server/build/privateContentPlugin';

const dir = process.env.NETWORKY_PRIVATE_CONTENT || DEFAULT_CONTENT_DIR;

const config = mergeConfig(base, { plugins: [privateContent(dir, __dirname)] });
// Replaced, not merged: mergeConfig would append to the app's include list.
config.test = { ...config.test, include: [`${dir}/**/*.test.ts`, 'server/**/*.test.ts'] };

export default config;
