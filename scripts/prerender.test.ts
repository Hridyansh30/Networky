import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build script, no types
import { page, siteUrl } from './prerender.mjs';

const template = `<!doctype html><html><head><meta name="description" content="old" /><title>Networky</title></head><body><div id="root"></div></body></html>`;

describe('prerendered problem pages', () => {
  it('get their own title, description and body, escaped', () => {
    const html: string = page(template, { path: '/problems/x', title: 'A <b> & "c"', description: 'D <script>', body: '<h1>ok</h1>', site: null });
    expect(html).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot; · Networky</title>');
    expect(html).toContain('<meta name="description" content="D &lt;script&gt;" />');
    expect(html).not.toContain('content="old"');
    expect(html).toContain('<div id="root"><main class="prerendered"><h1>ok</h1></main></div>');
    expect(html).not.toContain('canonical');
  });

  it('add a canonical link only with an https SITE_URL', () => {
    expect(page(template, { path: '/problems/x', title: 't', description: 'd', body: '', site: 'https://networky.pages.dev' })).toContain('<link rel="canonical" href="https://networky.pages.dev/problems/x" />');
    expect(page(template, { path: '/p', title: 't', description: 'd', body: '', site: 'https://networky.pages.dev' })).toContain('<meta property="og:image" content="https://networky.pages.dev/welcome/og-image.png" />');
    expect(siteUrl(undefined)).toBeNull();
    expect(siteUrl('https://networky.pages.dev/anything')).toBe('https://networky.pages.dev');
    expect(() => siteUrl('http://networky.pages.dev')).toThrow('https');
  });
});
