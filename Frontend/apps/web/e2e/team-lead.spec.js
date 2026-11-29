import { test, expect } from '@playwright/test';

/**
 * Team Lead slice (Section 14 E2E): the operational board is composed from
 * pod-scoped records, its attention rows open the matching filtered work view,
 * the workload page lists only the lead's people, and the route is denied to a
 * staff session. Signs in through the real login flow like a person would.
 */

const GREETING = /good (morning|afternoon|evening)|शुभ (बिहान|दिउँसो|साँझ)/i;

async function signIn(page, portal) {
  await page.goto('/login');
  await page.getByRole('radio', { name: 'Administration', exact: true }).click();
  await page.getByRole('radio', { name: portal, exact: true }).click();
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page.getByRole('heading', { name: GREETING })).toBeVisible();
}

test('team lead home is a pod-scoped execution board', async ({ page }) => {
  await signIn(page, 'Team Lead');

  await expect(page.getByRole('heading', { name: 'Team execution' })).toBeVisible();
  await expect(page.getByText('Team members')).toBeVisible();
  // The pod is in the team-today list; an HR colleague outside it is not.
  await expect(page.getByText('Priya Sharma').first()).toBeVisible();
  await expect(page.getByText('Sarah Mitchell')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open team workload' })).toBeVisible();
});

test('a needs-attention row opens the task view it counts', async ({ page }) => {
  await signIn(page, 'Team Lead');

  const focusLink = page.locator('a[href^="/work/tasks?focus="]').first();
  test.skip((await focusLink.count()) === 0, 'the pod has no attention items in this seed');
  const href = await focusLink.getAttribute('href');
  const focus = new URL(href, 'http://localhost').searchParams.get('focus');

  await focusLink.click();
  await expect(page).toHaveURL(new RegExp(`focus=${focus}`));
  const label = {
    review: 'Waiting for review',
    overdue: 'Overdue',
    blocked: 'Blocked',
    unassigned: 'Unassigned',
  }[focus];
  await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('workload lists the pod and links to a member’s tasks', async ({ page }, testInfo) => {
  await signIn(page, 'Team Lead');
  await page.goto('/team/workload');

  await expect(page.getByRole('heading', { name: 'Team workload' })).toBeVisible();
  // A phone reads the pod as cards and a desktop as table rows — same records.
  const priya = testInfo.project.name.startsWith('mobile')
    ? page.getByRole('listitem').filter({ hasText: 'Priya Sharma' })
    : page.getByRole('row', { name: /Priya Sharma/ });
  await expect(priya).toBeVisible();
  await expect(page.getByText('Sarah Mitchell')).toHaveCount(0);

  await priya.getByRole('link').click();
  await expect(page).toHaveURL(/\/work\/tasks\?assignee=u_priya/);
  await expect(page.getByText(/Assigned to Priya Sharma/)).toBeVisible();
});

test('the team directory lists the pod, not the company', async ({ page }) => {
  await signIn(page, 'Team Lead');
  await page.goto('/team');

  await expect(page.getByRole('heading', { name: 'Team', exact: true })).toBeVisible();
  await expect(page.getByText(/Showing your team only/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Priya Sharma' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sarah Mitchell' })).toHaveCount(0);
});

test('staff cannot reach the workload route directly', async ({ page }) => {
  await signIn(page, 'Staff');
  await page.goto('/team/workload');
  await expect(page.getByRole('heading', { name: "You don't have access" })).toBeVisible();
});
