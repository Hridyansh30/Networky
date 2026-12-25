// Builds the API for Cloudflare Pages: server/worker.ts -> dist/_worker.js.
// Runs after the app build (npm run build), into the same dist/ folder, so
// the existing deploy step uploads both without knowing about the API.
//
// One ES module, everything bundled (Hono, zod, the engine): Workers load no
// packages at runtime.
//
// Private content: with NETWORKY_PRIVATE_CONTENT=<path to a checkout of the
// private content repo, usually .private-content>, the import of
// server/privateContent.ts is redirected to <path>/server.ts
// (server/build/privateContentPlugin.ts). Only this (server) build does
// that; the web build never sees the variable, and scripts/check-bundle.mjs
// checks it stayed out. docs/private-content.md has the whole setup.
import { defineConfig } from 'vite';
import { privateContent } from './server/build/privateContentPlugin';

export default defineConfig({
  plugins: [privateContent(process.env.NETWORKY_PRIVATE_CONTENT, __dirname)],
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false, // the app is already there
    target: 'es2022',
    minify: true,
    sourcemap: false,
    ssr: 'server/worker.ts',
    rollupOptions: {
      output: { entryFileNames: '_worker.js', format: 'es', inlineDynamicImports: true },
    },
  },
  ssr: { noExternal: true, target: 'webworker' },
});
