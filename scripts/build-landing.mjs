// Builds the landing page (landing/) into the workspace's own site, at
// dist/welcome/. One site, like LeetCode: a visitor who is not signed in gets
// the landing page at the bare address, a signed-in learner gets the
// problems (public/gate.js decides, before the app loads).
//
// Why one site and not two deploys: the sign-in cookie belongs to the
// workspace's address only (host-only, httpOnly), and free *.pages.dev
// addresses cannot share cookies, so a separate landing site could never
// tell who is signed in.
//
// VITE_WORKSPACE_URL=../ makes every landing button point one folder up, at
// the workspace, so the build works from any host or folder.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const landing = fileURLToPath(new URL('../landing/', import.meta.url));
const vite = fileURLToPath(new URL('../landing/node_modules/vite/bin/vite.js', import.meta.url));
if (!existsSync(vite)) {
  console.error('build-landing: landing/ has no dependencies yet. Run: npm ci --prefix landing');
  process.exit(1);
}
const out = fileURLToPath(new URL('../dist/welcome/', import.meta.url));
const run = spawnSync(process.execPath, [vite, 'build', '--outDir', out, '--emptyOutDir'], {
  cwd: landing,
  stdio: 'inherit',
  env: { ...process.env, VITE_WORKSPACE_URL: '../' },
});
process.exit(run.status ?? 1);
