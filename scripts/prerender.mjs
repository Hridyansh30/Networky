// Gives every public problem its own HTML page, so search engines can index it.
//
//   node scripts/prerender.mjs          (part of `npm run build`, after `vite build`)
//
// The app is a single-page app: without this, every address answers with the
// same empty index.html, and a crawler sees no title, no statement and no
// links. For each problem this writes dist/problems/<slug>.html: a copy of
// dist/index.html with the problem's own <title>, description and social
// tags, and its statement as plain HTML inside #root. The app's bundle is the
// same, and React replaces that HTML as soon as it starts, so visitors see
// the normal app. Cloudflare Pages serves /problems/<slug> from
// problems/<slug>.html by itself.
//
// Also writes dist/problems.html (the list, with a link to every problem),
// robots.txt, and, when SITE_URL is set (https://...), sitemap.xml and
// canonical links. Sitemaps must use absolute addresses, so without SITE_URL
// they are left out.
//
// Only what the Problems page already shows to anyone is used: title,
// difficulty, topic, statement and requirement texts. Never hidden tests,
// hints or solutions. Randomized problems show the values of one fixed seed;
// each learner still gets their own.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

export function siteUrl(raw = process.env.SITE_URL) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error(`SITE_URL is not a URL: ${raw}`);
  }
  if (u.protocol !== 'https:') throw new Error('SITE_URL must start with https://');
  return u.origin;
}

/** index.html with this page's title, description, social tags and body. */
export function page(template, { path, title, description, body, site }) {
  const full = `${title} · Networky`;
  const tags = [
    `<meta name="description" content="${esc(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${esc(full)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    ...(site
      ? [
          `<link rel="canonical" href="${esc(site + path)}" />`,
          `<meta property="og:url" content="${esc(site + path)}" />`,
          // The landing page's share picture (landing/scripts/og-image.cjs); social sites need an absolute address.
          `<meta property="og:image" content="${esc(site)}/welcome/og-image.png" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
        ]
      : []),
  ].join('\n    ');
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${esc(full)}</title>\n    ${tags}`);
  html = html.replace(/<meta name="description"[^>]*>\s*/, (m) => (m.includes(esc(description)) ? m : '')); // keep only ours
  if (!html.includes('<div id="root"></div>')) throw new Error('index.html has no empty <div id="root"></div>');
  return html.replace('<div id="root"></div>', `<div id="root"><main class="prerendered">${body}</main></div>`);
}

async function main() {
  const template = readFileSync(resolve(dist, 'index.html'), 'utf8');
  const site = siteUrl();
  const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  let problems;
  try {
    const { PROBLEMS, problemNumber } = await vite.ssrLoadModule('/src/problems/catalog/index.ts');
    const { instantiate } = await vite.ssrLoadModule('/src/problems/params.ts');
    problems = PROBLEMS.map((spec) => ({ n: problemNumber(spec.slug), random: !!spec.params, ...instantiate(spec, spec.params ? 1 : undefined) }));
  } finally {
    await vite.close();
  }

  mkdirSync(resolve(dist, 'problems'), { recursive: true });
  for (const p of problems) {
    const items = p.requirements.length ? p.requirements.map((r) => r.text) : (p.questions ?? []).map((q) => q.prompt);
    const body = [
      `<p><a href="/problems">Problems</a></p>`,
      `<h1>${p.n}. ${esc(p.title)}</h1>`,
      `<p>${esc(cap(p.difficulty))} · ${esc(p.topic)}</p>`,
      ...p.statement.split(/\n{2,}/).map((para) => `<p>${esc(para)}</p>`),
      items.length ? `<h2>${p.requirements.length ? 'Requirements' : 'Questions'}</h2><ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '',
      p.random ? '<p>The addresses in this problem change for each learner.</p>' : '',
      `<p>Solve it in your browser: build or fix the network, Run the visible tests, then Submit.</p>`,
    ].join('');
    const description = clip(`${cap(p.difficulty)} computer networking problem: ${p.statement.replace(/\s+/g, ' ')}`, 160);
    writeFileSync(resolve(dist, 'problems', `${p.slug}.html`), page(template, { path: `/problems/${p.slug}`, title: p.title, description, body, site }));
  }

  const list = `<h1>Computer networking problems</h1><p>${problems.length} problems you solve in a network simulator in your browser.</p><ol>${problems
    .map((p) => `<li><a href="/problems/${esc(p.slug)}">${esc(p.title)}</a> (${esc(cap(p.difficulty))}, ${esc(p.topic)})</li>`)
    .join('')}</ol>`;
  writeFileSync(resolve(dist, 'problems.html'), page(template, { path: '/problems', title: 'Computer networking problems', description: clip(`${problems.length} hands-on computer networking problems: subnetting, VLANs, routing, DHCP, NAT and more. Solve them in a network simulator in your browser.`, 160), body: list, site }));

  // Crawl the public pages; keep crawlers out of the API and the per-learner pages.
  const robots = ['User-agent: *', 'Disallow: /api/', 'Disallow: /workspace/', 'Disallow: /drills/', ...(site ? [`Sitemap: ${site}/sitemap.xml`] : []), ''].join('\n');
  writeFileSync(resolve(dist, 'robots.txt'), robots);
  if (site) {
    const urls = ['/welcome/', '/problems', ...problems.map((p) => `/problems/${p.slug}`), '/learn', ...[1, 2, 3, 4, 5, 6].map((n) => `/units/${n}`), '/leaderboard', '/contests'];
    writeFileSync(resolve(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(site + u)}</loc></url>`).join('\n')}\n</urlset>\n`);
  }
  console.log(`prerender: ${problems.length} problem pages, problems.html, robots.txt${site ? ', sitemap.xml' : ' (no SITE_URL: no sitemap or canonical links)'}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
