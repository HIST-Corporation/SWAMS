// @ts-check

/**
 * People and team contract checks — the directory it filters, the filter
 * metadata it offers, the checklist register and the team roster the session
 * scopes.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. They only read.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

// Fresh app per request: supertest 7.3 closes its shared server between
// requests, and a request created in that close window loses its address.
const api = {
  get: (path) => request(buildApp()).get(path),
  post: (path) => request(buildApp()).post(path),
};

const HR = 'sarah@swams.com';
const LEAD = 'anita@swams.com';
const STAFF = 'priya@swams.com';

async function tokenFor(email) {
  const res = await api
    .post('/api/v1/auth/login')
    .send({ email, password: 'password' })
    .set('Accept', 'application/json');
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('people meta: the filter choices the directory offers', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/meta').set(auth(token));
  assert.equal(res.status, 200);

  assert.deepEqual(Object.keys(res.body).sort(), [
    'departments',
    'designations',
    'employmentTypes',
    'statuses',
    'teams',
  ]);
  assert.deepEqual(res.body.employmentTypes, ['full_time', 'contract', 'probation', 'intern']);
  assert.deepEqual(res.body.statuses, ['active', 'on_leave', 'notice', 'former', 'archived']);

  // Department display names are keys the filters understand, not "HR".
  assert.ok(res.body.departments.includes('hr'));
  assert.ok(res.body.departments.includes('engineering'));
  assert.deepEqual(res.body.departments, [...res.body.departments].sort());
  assert.deepEqual(res.body.teams, [...res.body.teams].sort());
  assert.deepEqual(res.body.designations, [...res.body.designations].sort());
});

test('people: a directory row carries summary fields only', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people?q=priya').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 1);

  const [row] = res.body.rows;
  assert.deepEqual(Object.keys(row).sort(), [
    'dept',
    'designationKey',
    'email',
    'employeeId',
    'employmentType',
    'id',
    'initials',
    'joinDate',
    'managerId',
    'name',
    'site',
    'status',
    'team',
  ]);
  assert.equal(row.employeeId, 'HD-006');
  assert.equal(row.name, 'Priya Sharma');
  assert.equal(row.dept, 'engineering');
  assert.equal(row.team, 'Frontend');
  assert.equal(row.employmentType, 'full_time');
  assert.equal(row.status, 'active');
  assert.equal(row.managerId, 'u_anita');
  assert.match(row.joinDate, /^\d{4}-\d{2}-\d{2}$/);
});

test('people: dept, team, status, type and designation filter exact, not fuzzy', async () => {
  const token = await tokenFor(HR);
  const call = (query) => api.get(`/api/v1/people?${query}`).set(auth(token));

  const byDept = await call('dept=engineering');
  assert.equal(byDept.status, 200);
  assert.ok(byDept.body.rows.length > 0);
  assert.ok(byDept.body.rows.every((row) => row.dept === 'engineering'));
  assert.equal(byDept.body.total, byDept.body.rows.length);

  const byTeam = await call('team=Frontend');
  assert.deepEqual(
    byTeam.body.rows.map((row) => row.name).sort(),
    ['Priya Sharma', 'Sunita Rai', 'Tina Nguyen'],
  );

  const onNotice = await call('status=notice');
  assert.deepEqual(
    onNotice.body.rows.map((row) => row.name),
    ['Bibek Karki'],
  );

  const byType = await call('type=contract');
  assert.ok(byType.body.rows.length > 0);
  assert.ok(byType.body.rows.every((row) => row.employmentType === 'contract'));

  const byDesignation = await call('designation=qa');
  assert.deepEqual(
    byDesignation.body.rows.map((row) => row.designationKey),
    ['qa', 'qa'],
  );

  // \"hr\" is a department, never a substring of every address.
  const unknown = await call('dept=nope');
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.body, { rows: [], total: 0 });
});

test('people: staff have no directory or filter metadata → 403', async () => {
  const token = await tokenFor(STAFF);
  for (const path of ['/api/v1/people', '/api/v1/people/meta']) {
    const res = await api.get(path).set(auth(token));
    assert.equal(res.status, 403, `${path} should be forbidden for staff`);
  }
});

test('people checklists: the register opens on outstanding work with counted items', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/checklists').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 20, 'one checklist per seeded employee');

  const rows = res.body.rows;
  assert.equal(rows.filter((row) => row.status === 'in_progress').length, 3);
  assert.equal(rows[0].status, 'in_progress', 'open work comes first');

  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      'completedAt',
      'done',
      'id',
      'items',
      'outstanding',
      'overdue',
      'person',
      'personId',
      'source',
      'startDate',
      'startedAt',
      'status',
      'total',
      'type',
    ]);
    assert.deepEqual(Object.keys(row.person).sort(), ['employeeId', 'id', 'name']);
    assert.equal(row.personId, row.person.id);
    assert.equal(row.total, row.items.length);
    assert.equal(row.done, row.items.filter((item) => item.done).length);
    assert.equal(row.outstanding, row.total - row.done);
    assert.ok(row.overdue >= 0 && row.overdue <= row.outstanding);
    assert.match(row.startedAt, /^\d{4}-\d{2}-\d{2}T/);
    for (const item of row.items) {
      assert.deepEqual(Object.keys(item).sort(), [
        'category',
        'done',
        'doneAt',
        'doneBy',
        'dueDate',
        'key',
        'owner',
      ]);
      assert.match(item.dueDate, /^\d{4}-\d{2}-\d{2}$/);
    }
  }

  const anisha = rows.find((row) => row.person.name === 'Anisha Gurung');
  assert.equal(anisha.type, 'onboarding');
  assert.deepEqual([anisha.done, anisha.total], [6, 9]);
  const bibek = rows.find((row) => row.person.name === 'Bibek Karki');
  assert.equal(bibek.type, 'offboarding');

  const offboarding = await api
    .get('/api/v1/people/checklists?type=offboarding')
    .set(auth(token));
  assert.equal(offboarding.status, 200);
  assert.deepEqual(
    offboarding.body.rows.map((row) => row.type),
    ['offboarding'],
  );

  // The register is HR's; the directory permission is not enough.
  const staff = await api.get('/api/v1/people/checklists').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('team: HR reads the whole roster; a lead reads the pod they coordinate', async () => {
  const hr = await api.get('/api/v1/team').set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
  assert.deepEqual(Object.keys(hr.body).sort(), ['rows', 'scope']);
  assert.equal(hr.body.scope, 'organization');
  assert.equal(hr.body.rows.length, 20);
  for (const row of hr.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      'dept',
      'id',
      'initials',
      'name',
      'presence',
      'roleKey',
      'site',
      'status',
      'tasks',
    ]);
    assert.ok(['in', 'late', 'leave', 'out'].includes(row.presence));
    assert.ok(['online', 'offline'].includes(row.status));
    assert.ok(Number.isInteger(row.tasks) && row.tasks >= 0);
  }

  const lead = await api.get('/api/v1/team').set(auth(await tokenFor(LEAD)));
  assert.equal(lead.status, 200);
  assert.equal(lead.body.scope, 'team', 'the scope is the session\'s, not a client filter');
  assert.deepEqual(
    lead.body.rows.map((row) => row.name).sort(),
    ['Anita Thapa', 'Priya Sharma', 'Sunita Rai', 'Tina Nguyen'],
  );

  const staff = await api.get('/api/v1/team').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});
