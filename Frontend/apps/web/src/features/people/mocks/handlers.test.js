import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { peopleHandlers } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';
import { resetPeopleStore } from '../../../mocks/peopleStore.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...peopleHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_people', sessionKey: 'hr' });
  server.listen({ onUnhandledRequest: 'error' });
});
beforeEach(() => {
  resetPeopleStore();
  setAuth({ token: 'tok_people', sessionKey: 'hr' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_people' };
const base = 'http://localhost/api/v1';

describe('people mock contract', () => {
  it('rejects an unauthenticated request', async () => {
    const res = await fetch(`${base}/people`);
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('unauthenticated');
  });

  it('serves the directory with filters', async () => {
    const res = await fetch(`${base}/people?dept=engineering&status=active`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows.length).toBeGreaterThan(0);
    for (const row of body.rows) {
      expect(row.dept).toBe('engineering');
      expect(row.status).toBe('active');
      // Restricted sections never travel in a directory row.
      expect(row).not.toHaveProperty('personal');
      expect(row).not.toHaveProperty('compensation');
    }
  });

  it('creates an employee and returns the new record', async () => {
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Maya Karki',
        email: 'maya.karki@swams.com',
        dept: 'design',
        team: 'Design',
        designationKey: 'design',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.person.name).toBe('Maya Karki');
    expect(body.person.employeeId).toMatch(/^HD-/);

    const list = await (await fetch(`${base}/people?q=maya`, { headers: auth })).json();
    expect(list.rows.some((row) => row.name === 'Maya Karki')).toBe(true);
  });

  it('refuses a duplicate email', async () => {
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Priya Duplicate',
        email: 'priya@swams.com',
        dept: 'engineering',
        designationKey: 'frontend',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('email_taken');
  });

  it('forbids people administration without users.manage', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Should Not Exist',
        email: 'no@swams.com',
        dept: 'engineering',
        designationKey: 'qa',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('hides personal and document data from a manager session', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'manager' });
    const res = await fetch(`${base}/people/u_priya`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.person.personal).toBeNull();
    expect(body.person.documents).toEqual([]);
    expect(body.access.canEdit).toBe(false);
  });

  it('records a lifecycle change instead of deleting history', async () => {
    const missingReason = await fetch(`${base}/people/u_bibek/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'former' }),
    });
    expect(missingReason.status).toBe(422);
    expect((await missingReason.json()).code).toBe('reason_required');

    const res = await fetch(`${base}/people/u_priya/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'notice', reason: 'Resignation received.', effectiveDate: '2026-11-30' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.person.status).toBe('notice');
    expect(body.person.history.some((entry) => entry.type === 'status')).toBe(true);
    // The record and its documents still exist.
    expect(body.person.documents.length).toBeGreaterThan(0);
  });

  it('serves the onboarding and offboarding register to HR only', async () => {
    const res = await fetch(`${base}/people/checklists`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    const sunita = body.rows.find((row) => row.person.id === 'u_sunita');
    expect(sunita.type).toBe('onboarding');
    expect(sunita.status).toBe('in_progress');
    expect(sunita.outstanding).toBe(sunita.total - sunita.done);
    expect(sunita.items).toHaveLength(sunita.total);
    expect(body.rows.some((row) => row.person.id === 'u_bibek' && row.type === 'offboarding')).toBe(true);

    const filtered = await (await fetch(`${base}/people/checklists?type=offboarding`, { headers: auth })).json();
    expect(filtered.rows.every((row) => row.type === 'offboarding')).toBe(true);

    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const denied = await fetch(`${base}/people/checklists`, { headers: auth });
    expect(denied.status).toBe(403);
  });

  it('opens an onboarding checklist for a new employee and closes it on the last item', async () => {
    const created = await (
      await fetch(`${base}/people`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Niraj Shrestha',
          email: 'niraj.shrestha@swams.com',
          dept: 'engineering',
          designationKey: 'qa',
          joinDate: '2026-12-01',
        }),
      })
    ).json();

    const list = await (
      await fetch(`${base}/people/${created.person.id}/checklists`, { headers: auth })
    ).json();
    expect(list.rows).toHaveLength(1);
    const checklist = list.rows[0];
    expect(checklist.type).toBe('onboarding');
    expect(checklist.source).toBe('joined');
    expect(checklist.items[0].dueDate).toBeTruthy();

    let current = checklist;
    while (current.status === 'in_progress') {
      const item = current.items.find((row) => !row.done);
      const res = await fetch(`${base}/people/checklists/${current.id}/items/${item.key}`, {
        method: 'PATCH',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({ done: true }),
      });
      expect(res.status).toBe(200);
      current = (await res.json()).checklist;
    }
    expect(current.status).toBe('complete');
    expect(current.overdue).toBe(0);

    const closed = await fetch(`${base}/people/checklists/${current.id}/items/${current.items[0].key}`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ done: true }),
    });
    expect(closed.status).toBe(409);
    expect((await closed.json()).code).toBe('checklist_closed');

    const profile = await (await fetch(`${base}/people/${created.person.id}`, { headers: auth })).json();
    expect(profile.person.history.some((entry) => entry.summaryKey === 'checklistCompleted')).toBe(true);
  });

  it('starts offboarding when an employee moves to notice and refuses a duplicate register', async () => {
    const change = await fetch(`${base}/people/u_priya/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'notice', reason: 'Resignation received.', effectiveDate: '2026-12-01' }),
    });
    expect(change.status).toBe(200);

    const list = await (
      await fetch(`${base}/people/u_priya/checklists`, { headers: auth })
    ).json();
    const offboarding = list.rows.find((row) => row.type === 'offboarding');
    expect(offboarding).toBeTruthy();
    expect(offboarding.status).toBe('in_progress');
    expect(offboarding.startDate).toBe('2026-12-01');

    const duplicate = await fetch(`${base}/people/u_priya/checklists`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'offboarding' }),
    });
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).code).toBe('already_started');
  });

  it('stores document metadata only', async () => {
    const res = await fetch(`${base}/people/u_priya/documents`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'PAN certificate', category: 'identity' }),
    });
    expect(res.status).toBe(201);
    const { document } = await res.json();
    expect(document.storage).toBe('metadata_only');
  });
});
