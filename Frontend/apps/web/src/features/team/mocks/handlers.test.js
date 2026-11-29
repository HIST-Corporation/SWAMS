import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { teamHandlers } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';

// `msw/node` has no `location`; give node an origin for relative matching.
globalThis.location = new URL('http://localhost/');

const server = setupServer(...teamHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_test', sessionKey: 'staff' });
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => setAuth({ token: 'tok_test', sessionKey: 'staff' }));
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_test' };
const base = 'http://localhost/api/v1';

describe('team directory mock contract', () => {
  it('401s without a token', async () => {
    const res = await fetch(`${base}/team`);
    expect(res.status).toBe(401);
  });

  it('sends a team lead their pod, with counts from the task store', async () => {
    setAuth({ token: 'tok_test', sessionKey: 'teamLead' });
    const res = await fetch(`${base}/team`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.scope).toBe('team');
    expect(body.rows).toHaveLength(7);
    expect(body.rows.map((row) => row.id)).toContain('u_priya');
    expect(body.rows.map((row) => row.id)).not.toContain('u_sarah');
    for (const row of body.rows) {
      expect(row.name).toBeTruthy();
      expect(typeof row.tasks).toBe('number');
    }
  });

  it('keeps the company roster for every other role', async () => {
    const res = await fetch(`${base}/team`, { headers: auth });
    const body = await res.json();
    expect(body.scope).toBe('organization');
    expect(body.rows.length).toBeGreaterThan(7);
    expect(body.rows.map((row) => row.id)).toContain('u_sarah');
  });
});
