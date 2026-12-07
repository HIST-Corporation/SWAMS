// @ts-check

/**
 * Department contract checks — the record a manager owns, the people the
 * server scopes to it and the edits that stay inside the session's scope.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * Targets the seeded test database. Writes are reverted in `finally` so a
 * rerun starts from the seed.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const app = buildApp();
const api = {
  get: (path) => request(app).get(path),
  post: (path) => request(app).post(path),
  patch: (path) => request(app).patch(path),
};

const MANAGER = 'ramesh@swams.com';
const HR = 'sarah@swams.com';
const LEAD = 'anita@swams.com';
const STAFF = 'priya@swams.com';

const tokens = new Map();
async function tokenFor(email) {
  if (!tokens.has(email)) {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email, password: 'password' })
      .set('Accept', 'application/json');
    assert.equal(res.status, 200, `login failed for ${email}`);
    tokens.set(email, res.body.accessToken);
  }
  return tokens.get(email);
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

const DEPARTMENT_KEYS = ['description', 'headcount', 'id', 'manager', 'name', 'teams'];
const MEMBER_KEYS = [
  'dept',
  'id',
  'initials',
  'name',
  'presence',
  'roleKey',
  'site',
  'status',
  'tasks',
];

/** The seeded department the manager account belongs to. */
async function engineering() {
  const dept = await prisma.department.findFirst({
    where: { name: 'Engineering' },
    select: { id: true },
  });
  assert.ok(dept, 'the seed creates an Engineering department');
  return dept.id;
}

test('department: a manager reads the department they are assigned to', async () => {
  const token = await tokenFor(MANAGER);
  const id = await engineering();

  const board = await api.get('/api/v1/dashboard/manager').set(auth(token));
  assert.equal(board.status, 200);
  assert.equal(board.body.department.id, id, 'the board names the same department');

  const res = await api.get(`/api/v1/departments/${id}`).set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body), ['department']);

  const { department } = res.body;
  assert.deepEqual(Object.keys(department).sort(), DEPARTMENT_KEYS);
  assert.equal(department.id, id);
  assert.equal(department.name, 'Engineering');
  assert.equal(department.description, null, 'nothing has described it yet');
  const seat = await prisma.user.findFirst({
    where: { departmentId: id, role: 'manager' },
    select: { id: true, name: true },
  });
  assert.ok(seat, 'the seed places a manager in the department');
  assert.equal(department.manager.id, seat.id, 'the manager owns the record');
  assert.equal(department.headcount, board.body.department.headcount);
  assert.ok(Array.isArray(department.teams));
  for (const team of department.teams) {
    assert.deepEqual(Object.keys(team).sort(), ['id', 'lead', 'members', 'name']);
    assert.equal(typeof team.members, 'number');
  }
});

test('department: the scope is the session’s, not the id’s', async () => {
  const id = await engineering();
  const other = await prisma.department.findFirst({
    where: { name: { not: 'Engineering' } },
    select: { id: true },
  });
  assert.ok(other);

  const manager = await tokenFor(MANAGER);
  const outside = await api.get(`/api/v1/departments/${other.id}`).set(auth(manager));
  assert.equal(outside.status, 403);
  assert.equal(outside.body.code, 'out_of_scope');

  const missing = await api.get('/api/v1/departments/dep_nobody').set(auth(manager));
  assert.equal(missing.status, 403, 'scope is checked before existence');

  // HR reads any department in the org.
  const hr = await api.get(`/api/v1/departments/${other.id}`).set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
  assert.equal(hr.body.department.id, other.id);

  // Staff hold no team.read at all.
  const staff = await api.get(`/api/v1/departments/${id}`).set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('department members: presence and load, scoped to the department', async () => {
  const token = await tokenFor(MANAGER);
  const id = await engineering();

  const res = await api.get(`/api/v1/departments/${id}/members`).set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['departmentId', 'rows']);
  assert.equal(res.body.departmentId, id);

  const rows = res.body.rows;
  assert.ok(rows.length > 0);
  assert.equal(rows.length, (await api.get(`/api/v1/departments/${id}`).set(auth(token))).body.department.headcount);

  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), MEMBER_KEYS);
    assert.equal(row.dept, 'engineering', 'no other department leaks in');
    assert.ok(['in', 'late', 'leave', 'out'].includes(row.presence));
    assert.ok(Number.isInteger(row.tasks) && row.tasks >= 0);
  }

  // The manager is a member of the department they read.
  const self = rows.find((row) => row.name === 'Ramesh Adhikari');
  assert.ok(self, 'the department includes its manager');

  const other = await prisma.department.findFirst({
    where: { name: { not: 'Engineering' } },
    select: { id: true },
  });
  const outside = await api
    .get(`/api/v1/departments/${other.id}/members`)
    .set(auth(token));
  assert.equal(outside.status, 403);
});

test('department: an edit is scoped, validated and audited', async () => {
  const id = await engineering();
  const manager = await tokenFor(MANAGER);
  const original = await prisma.department.findUnique({
    where: { id },
    select: { name: true, managerId: true },
  });

  try {
    const empty = await api.patch(`/api/v1/departments/${id}`).set(auth(manager)).send({});
    assert.equal(empty.status, 422);
    assert.equal(empty.body.code, 'no_change');

    const badName = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(manager))
      .send({ name: '' });
    assert.equal(badName.status, 422);
    assert.equal(badName.body.code, 'invalid_name');

    const taken = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(manager))
      .send({ name: 'HR' });
    assert.equal(taken.status, 422);
    assert.equal(taken.body.code, 'name_taken');

    // A manager must be an active member of the department they would lead.
    const outsider = await prisma.user.findFirst({
      where: { departmentId: { not: id }, active: true },
      select: { id: true },
    });
    assert.ok(outsider);
    const badManager = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(manager))
      .send({ managerId: outsider.id });
    assert.equal(badManager.status, 422);
    assert.equal(badManager.body.code, 'invalid_manager');

    const described = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(manager))
      .send({ description: '  Product engineering.  ' });
    assert.equal(described.status, 200);
    assert.equal(described.body.department.description, 'Product engineering.');
    assert.deepEqual(Object.keys(described.body.department).sort(), DEPARTMENT_KEYS);

    const member = await prisma.user.findFirst({
      where: { departmentId: id, active: true },
      select: { id: true, name: true },
    });
    const named = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(manager))
      .send({ managerId: member.id });
    assert.equal(named.status, 200);
    assert.equal(named.body.department.manager.id, member.id);
    assert.equal(named.body.department.manager.name, member.name);

    // The edit is the org's trail, not a silent write.
    const trail = await prisma.auditLog.findFirst({
      where: { entity: 'department', action: 'profileUpdated' },
      orderBy: { createdAt: 'desc' },
      select: { details: true },
    });
    assert.ok(trail);
    assert.equal(trail.details.departmentId, id);

    // A team lead holds no team.manage.
    const lead = await api
      .patch(`/api/v1/departments/${id}`)
      .set(auth(await tokenFor(LEAD)))
      .send({ description: 'Not allowed' });
    assert.equal(lead.status, 403);
  } finally {
    await prisma.department.update({
      where: { id },
      data: { name: original.name, description: null, managerId: original.managerId },
    });
    await prisma.auditLog.deleteMany({
      where: { entity: 'department', action: 'profileUpdated' },
    });
  }
});
