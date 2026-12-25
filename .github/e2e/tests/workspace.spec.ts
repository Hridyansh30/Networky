import { expect, test } from '@playwright/test';
import { watchForProblems } from './guards';

test('the workspace loads and renders without errors', async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto('./problems');

  // The production CSP must be present (it is only added by `vite build`).
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");

  // React mounted a visible UI (a blank page means the bundle crashed).
  await expect(page.locator('#root *:visible').first()).toBeVisible();
  await page.waitForLoadState('networkidle');

  expect(problems).toEqual([]);
});

// The front door (public/gate.js), like LeetCode's: one address, the landing
// page for visitors, the problems for signed-in learners.
test.describe('front door', () => {
  test('a visitor who is not signed in sees the landing page', async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto('./');
    await expect(page).toHaveURL(/\/welcome\/$/);
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  });

  test("the landing page's button opens the problems", async ({ page }) => {
    await page.goto('./welcome/');
    await page.locator('a.nav-cta').click();
    await expect(page).toHaveURL(/\/problems$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Problems');
  });

  test('a signed-in learner goes straight to the problems', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('networky:signed-in', '1'));
    await page.goto('./');
    await expect(page).not.toHaveURL(/welcome/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Problems');
  });

  test('deep links skip the front door', async ({ page }) => {
    await page.goto('./lab/static-routes');
    await expect(page).toHaveURL(/\/playground$/);
  });

  test('an old #/ link still opens its page, at its new address', async ({ page }) => {
    await page.goto('./#/problems/static-routes');
    await expect(page).toHaveURL(/\/problems\/static-routes$/);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeVisible();
  });

  test('a problem has its own page for search engines, and the app takes over', async ({ page, request }) => {
    const html = await (await request.get('./problems/static-routes')).text();
    expect(html).toContain('<title>Route between two sites · Networky</title>');
    expect(html).toMatch(/<main class="prerendered"><p><a href="\/problems">Problems<\/a><\/p><h1>\d+\. /);
    await page.goto('./problems/static-routes');
    await expect(page.locator('.prerendered')).toHaveCount(0);
  });
});
