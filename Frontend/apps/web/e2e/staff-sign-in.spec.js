import { test, expect } from '@playwright/test';

/**
 * Every staff demo account signs in through the Staff portal (Section 14 E2E).
 *
 * The reported failure was "That email or password didn't match" for a
 * prefilled demo account: the request had reached the dev server instead of the
 * mock (a 502, reported as bad credentials). These tests assert the login POST
 * is answered 200 by the mock AND that the persona's own board opens, so a
 * fall-through or a mis-routed demo address fails here instead of looking like
 * a wrong password.
 */

const GREETING = /good (morning|afternoon|evening)|शुभ (बिहान|दिउँसो|साँझ)/i;

const PERSONAS = [
  { card: 'Frontend Dev', name: 'Priya Sharma', email: 'priya@swams.com' },
  { card: 'Backend Dev', name: 'James Wilson', email: 'james@swams.com' },
  { card: 'QA Engineer', name: 'Tina Nguyen', email: 'tina@swams.com' },
  { card: 'DevOps', name: 'Raj Kumar', email: 'raj@swams.com' },
];

for (const persona of PERSONAS) {
  test(`the ${persona.card} demo account signs in from the Staff portal`, async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('radio', { name: 'Staff', exact: true }).click();
    await page.getByRole('radio', { name: persona.card, exact: true }).click();
    // The card owns the address; the mock decides the session from it.
    await expect(page.getByLabel(/work email/i)).toHaveValue(persona.email);

    const login = page.waitForResponse(
      (response) =>
        response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: /sign in/i }).click();

    // 200 from the mock — a 502 here is the dev server answering, which the
    // login screen reports as "that email or password didn't match".
    expect((await login).status()).toBe(200);

    await expect(page.getByRole('heading', { name: GREETING })).toBeVisible();
    await expect(page.getByRole('button', { name: persona.name })).toBeVisible();
  });
}
