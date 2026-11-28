import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { performanceHandlers, resetPerformanceStore } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...performanceHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_perf', sessionKey: 'hr' });
  server.listen({ onUnhandledRequest: 'error' });
});
beforeEach(() => {
  resetPerformanceStore();
  setAuth({ token: 'tok_perf', sessionKey: 'hr' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_perf' };
const json = { ...auth, 'content-type': 'application/json' };
const base = 'http://localhost/api/v1';

describe('performance mock contract', () => {
  it('rejects unauthenticated and unauthorized sessions', async () => {
    expect((await fetch(`${base}/performance`)).status).toBe(401);

    setAuth({ token: 'tok_perf', sessionKey: 'staff' });
    const denied = await fetch(`${base}/performance`, { headers: auth });
    expect(denied.status).toBe(403);
  });

  it('validates cycle dates and creates a draft', async () => {
    const invalid = await fetch(`${base}/performance/cycles`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ name: 'Q1 2027', start: '2027-01-01', end: '2027-03-31', reviewDue: '2027-03-01' }),
    });
    expect(invalid.status).toBe(422);

    const res = await fetch(`${base}/performance/cycles`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ name: 'Q1 2027', start: '2027-01-01', end: '2027-03-31', reviewDue: '2027-04-15' }),
    });
    expect(res.status).toBe(201);
    expect((await res.json()).cycle.status).toBe('draft');
  });

  it('refuses to close a cycle with open reviews', async () => {
    const res = await fetch(`${base}/performance/cycles/cyc_2026_h1`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'closed' }),
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('reviews_open');
  });

  it('enforces the 100-point goal weight budget per employee and cycle', async () => {
    const res = await fetch(`${base}/performance/goals`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        cycleId: 'cyc_2026_h1',
        employeeId: 'u_priya',
        employeeName: 'Priya Sharma',
        title: 'Extra goal',
        weight: 40,
      }),
    });
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe('weight_total');
  });

  it('lets HR cancel a review but never write an assessment', async () => {
    const refuse = await fetch(`${base}/performance/reviews/rev_1`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ rating: 5 }),
    });
    expect(refuse.status).toBe(403);
    expect((await refuse.json()).code).toBe('manager_owned');

    const reason = await fetch(`${base}/performance/reviews/rev_1`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'cancelled' }),
    });
    expect(reason.status).toBe(422);

    const res = await fetch(`${base}/performance/reviews/rev_1`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'cancelled', reason: 'Manager left the team' }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).review.status).toBe('cancelled');
  });

  it('rejects a duplicate review for the same employee and cycle', async () => {
    const res = await fetch(`${base}/performance/reviews`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ cycleId: 'cyc_2026_h1', employeeId: 'u_priya', managerId: 'u_ramesh' }),
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('review_exists');
  });
});
