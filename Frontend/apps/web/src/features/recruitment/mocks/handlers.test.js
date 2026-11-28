import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { recruitmentHandlers, resetRecruitmentStore } from './handlers.js';
import { peopleHandlers } from '../../people/mocks/handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';
import { resetPeopleStore } from '../../../mocks/peopleStore.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...recruitmentHandlers, ...peopleHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_recruit', sessionKey: 'hr' });
  server.listen({ onUnhandledRequest: 'error' });
});
beforeEach(() => {
  resetRecruitmentStore();
  resetPeopleStore();
  setAuth({ token: 'tok_recruit', sessionKey: 'hr' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_recruit' };
const base = 'http://localhost/api/v1';

describe('recruitment mock contract', () => {
  it('rejects unauthenticated and unauthorized sessions', async () => {
    const anon = await fetch(`${base}/recruitment/jobs`);
    expect(anon.status).toBe(401);

    setAuth({ token: 'tok_recruit', sessionKey: 'staff' });
    const denied = await fetch(`${base}/recruitment/jobs`, { headers: auth });
    expect(denied.status).toBe(403);
  });

  it('creates a job opening with a validated position count', async () => {
    const invalid = await fetch(`${base}/recruitment/jobs`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ titleKey: 'qaEngineer', dept: 'engineering', designationKey: 'qa', openings: 0 }),
    });
    expect(invalid.status).toBe(422);

    const res = await fetch(`${base}/recruitment/jobs`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        titleKey: 'qaEngineer',
        dept: 'engineering',
        designationKey: 'qa',
        openings: 2,
      }),
    });
    expect(res.status).toBe(201);
    expect((await res.json()).job.status).toBe('open');
  });

  it('adds a candidate at the applied stage', async () => {
    const res = await fetch(`${base}/recruitment/candidates`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Kritika Shah',
        email: 'kritika@example.com',
        jobId: 'job_1',
      }),
    });
    expect(res.status).toBe(201);
    expect((await res.json()).candidate.stage).toBe('applied');
  });

  it('requires a reason before rejecting a candidate', async () => {
    const res = await fetch(`${base}/recruitment/candidates/cand_1/stage`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ stage: 'rejected' }),
    });
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe('note_required');
  });

  it('hires a candidate into the shared employee directory exactly once', async () => {
    const res = await fetch(`${base}/recruitment/candidates/cand_3/stage`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ stage: 'hired' }),
    });
    expect(res.status).toBe(200);
    const { candidate } = await res.json();
    expect(candidate.stage).toBe('hired');
    expect(candidate.employeeId).toBeTruthy();

    const people = await (await fetch(`${base}/people?q=Rekha`, { headers: auth })).json();
    expect(people.rows.some((row) => row.name === 'Rekha Koirala')).toBe(true);

    // The hire hand-off also opens the new employee's onboarding checklist.
    const checklists = await (
      await fetch(`${base}/people/${candidate.employeeId}/checklists`, { headers: auth })
    ).json();
    expect(checklists.rows).toHaveLength(1);
    expect(checklists.rows[0].type).toBe('onboarding');
    expect(checklists.rows[0].source).toBe('recruitment');
    expect(checklists.rows[0].status).toBe('in_progress');

    const again = await fetch(`${base}/recruitment/candidates/cand_3/stage`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ stage: 'hired' }),
    });
    expect(again.status).toBe(409);
  });

  it('schedules an interview and moves the candidate into the interview stage', async () => {
    const res = await fetch(`${base}/recruitment/interviews`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        candidateId: 'cand_2',
        at: '2026-11-10T10:00:00+05:45',
        mode: 'video',
        interviewer: 'Anita Thapa',
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.interview.status).toBe('scheduled');
    expect(body.candidate.stage).toBe('interview');
  });

  it('cancels a scheduled interview', async () => {
    const res = await fetch(`${base}/recruitment/interviews/int_1`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).interview.status).toBe('cancelled');
  });
});
