import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { policiesHandlers, resetPoliciesStore } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...policiesHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_policy', sessionKey: 'hr' });
  server.listen({ onUnhandledRequest: 'error' });
});
beforeEach(() => {
  resetPoliciesStore();
  setAuth({ token: 'tok_policy', sessionKey: 'hr' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_policy' };
const json = { ...auth, 'content-type': 'application/json' };
const base = 'http://localhost/api/v1';

async function createDraft(overrides = {}) {
  const res = await fetch(`${base}/policies`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      title: 'Travel policy',
      category: 'conduct',
      version: '1.0',
      effectiveDate: '2027-01-01',
      reviewDue: '2027-12-01',
      summary: 'How travel is requested and approved.',
      ...overrides,
    }),
  });
  return { res, body: await res.json() };
}

describe('HR policies mock contract', () => {
  it('rejects unauthenticated and unauthorized sessions', async () => {
    expect((await fetch(`${base}/policies`)).status).toBe(401);

    setAuth({ token: 'tok_policy', sessionKey: 'staff' });
    const denied = await fetch(`${base}/policies`, { headers: auth });
    expect(denied.status).toBe(403);
  });

  it('creates a draft and rejects a duplicate title and version', async () => {
    const { res, body } = await createDraft();
    expect(res.status).toBe(201);
    expect(body.policy.status).toBe('draft');

    const duplicate = await createDraft();
    expect(duplicate.res.status).toBe(409);
    expect(duplicate.body.code).toBe('version_exists');
  });

  it('validates review dates against the effective date', async () => {
    const { res, body } = await createDraft({ reviewDue: '2026-12-01' });
    expect(res.status).toBe(422);
    expect(body.code).toBe('review_date_invalid');
  });

  it('refuses to publish without a summary, then publishes', async () => {
    const { body } = await createDraft({ summary: '' });
    const blocked = await fetch(`${base}/policies/${body.policy.id}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'published' }),
    });
    expect(blocked.status).toBe(422);
    expect((await blocked.json()).code).toBe('summary_required');

    const withSummary = await fetch(`${base}/policies/${body.policy.id}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ summary: 'Travel rules.' }),
    });
    expect(withSummary.status).toBe(200);

    const res = await fetch(`${base}/policies/${body.policy.id}`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'published' }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).policy.status).toBe('published');
  });

  it('requires a reason to archive and keeps the record afterwards', async () => {
    const noReason = await fetch(`${base}/policies/pol_conduct`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'archived' }),
    });
    expect(noReason.status).toBe(422);
    expect((await noReason.json()).code).toBe('reason_required');

    const res = await fetch(`${base}/policies/pol_conduct`, {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify({ status: 'archived', reason: 'Replaced by v3' }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).policy.status).toBe('archived');

    const list = await (await fetch(`${base}/policies`, { headers: auth })).json();
    expect(list.policies.some((policy) => policy.id === 'pol_conduct')).toBe(true);
  });

  it('creates a template record and validates its description', async () => {
    const invalid = await fetch(`${base}/policies/templates`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ name: 'Reference check', category: 'conduct' }),
    });
    expect(invalid.status).toBe(422);

    const res = await fetch(`${base}/policies/templates`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ name: 'Reference check', category: 'conduct', description: 'Two references per hire.' }),
    });
    expect(res.status).toBe(201);
    expect((await res.json()).template.name).toBe('Reference check');
  });
});
