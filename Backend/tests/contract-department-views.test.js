// @ts-check

/**
 * Department attendance and coverage checks — the register adds up, the
 * coverage window is real calendar days, and both stay inside the session's
 * department.
 *
 * Run: `npm test` / `npm run test:integration`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const app = buildApp();
const api = {
  get: (path) => request(app).get(path),
  post: (path) => request(app).post(path),
};

const MANAGER = 'ramesh@swams.com';
const HR = 'sarah@swams.com';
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

const ATTENDANCE_KEYS = ['date', 'departmentId', 'rows', 'shift', 'summary'];
const ROW_KEYS = ['clockIn', 'clockOut', 'id', 'name', 'site', 'status', 'workedMinutes'];

async function engineering() {
  const dept = await prisma.department.findFirst({ where: { name: 'Engineering' }, select: { id: true } });
  assert.ok(dept);
  return dept.id;
}

test('department attendance: the register adds up and stays in scope', async () => {
  const token = await tokenFor(MANAGER);
  const id = await engineering();

  const res = await api.get(`/api/v1/departments/${id}/attendance`).set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ATTENDANCE_KEYS);
  assert.equal(res.body.departmentId, id);

  const { summary, rows } = res.body;
  assert.deepEqual(Object.keys(summary).sort(), ['absent', 'headcount', 'in', 'late', 'leave']);
  assert.equal(rows.length, summary.headcount, 'one row per active person');
  assert.equal(summary.in + summary.late + summary.leave + summary.absent, summary.headcount);

  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
    assert.ok(['in', 'late', 'leave', 'absent'].includes(row.status));
    assert.equal(row.site.length > 0, true);
  }
  assert.ok(res.body.shift.startTime && res.body.shift.endTime);
  assert.equal(typeof res.body.shift.workdayMinutes, 'number');

  const badDate = await api
    .get(`/api/v1/departments/${id}/attendance?date=08-12-2026`)
    .set(auth(token));
  assert.equal(badDate.status, 422);
  assert.equal(badDate.body.code, 'invalid_date');

  const other = await prisma.department.findFirst({
    where: { AND: [{ name: { not: 'Engineering' } }] },
    select: { id: true },
  });
  const outside = await api
    .get(`/api/v1/departments/${other.id}/attendance`)
    .set(auth(token));
  assert.equal(outside.status, 403);
  assert.equal(outside.body.code, 'out_of_scope');

  const staff = await api.get(`/api/v1/departments/${id}/attendance`).set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);

  const hr = await api.get(`/api/v1/departments/${other.id}/attendance`).set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
});

test('department coverage: approved leave lands on every day it spans', async () => {
  const token = await tokenFor(MANAGER);
  const id = await engineering();
  const person = await prisma.user.findFirst({
    where: { departmentId: id, active: true },
    select: { id: true, name: true, orgId: true },
  });
  assert.ok(person);

  const created = await prisma.leaveRequest.create({
    data: {
      orgId: person.orgId,
      requesterId: person.id,
      typeKey: 'annual',
      from: '2026-12-10',
      to: '2026-12-12',
      days: 3,
      status: 'approved',
      reason: 'Contract coverage window',
    },
    select: { id: true },
  });

  try {
    const res = await api
      .get(`/api/v1/departments/${id}/coverage?from=2026-12-08&days=7`)
      .set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), [
      'days',
      'departmentId',
      'departmentName',
      'from',
      'rows',
      'to',
    ]);
    assert.equal(res.body.departmentName, 'Engineering');
    assert.equal(res.body.from, '2026-12-08');
    assert.equal(res.body.to, '2026-12-14');
    assert.equal(res.body.days.length, 7);
    assert.deepEqual(
      res.body.days.map((day) => day.date),
      ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'],
    );

    const away = (date) =>
      res.body.days.find((day) => day.date === date).away.map((entry) => entry.id);
    assert.deepEqual(away('2026-12-09'), []);
    assert.deepEqual(away('2026-12-10'), [person.id]);
    assert.deepEqual(away('2026-12-12'), [person.id]);
    assert.deepEqual(away('2026-12-13'), []);

    const row = res.body.rows.find((entry) => entry.id === created.id);
    assert.ok(row);
    assert.equal(row.person.name, person.name);
    assert.equal(row.status, 'approved');

    // The window is clamped to the view's own limit.
    const wide = await api
      .get(`/api/v1/departments/${id}/coverage?from=2026-12-08&days=400`)
      .set(auth(token));
    assert.equal(wide.body.days.length, 60);

    const badDays = await api
      .get(`/api/v1/departments/${id}/coverage?from=2026-12-08&days=abc`)
      .set(auth(token));
    assert.equal(badDays.body.days.length, 14);
  } finally {
    await prisma.leaveRequest.delete({ where: { id: created.id } });
  }
});

test('department schedule: a seven-day roster that already marks approved leave', async () => {
  const token = await tokenFor(MANAGER);
  const id = await engineering();
  const person = await prisma.user.findFirst({
    where: { departmentId: id, active: true },
    select: { id: true, name: true, orgId: true },
  });
  assert.ok(person);

  const created = await prisma.leaveRequest.create({
    data: {
      orgId: person.orgId,
      requesterId: person.id,
      typeKey: 'annual',
      from: '2026-12-20',
      to: '2026-12-21',
      days: 2,
      status: 'approved',
      reason: 'Roster window',
    },
    select: { id: true },
  });

  try {
    const res = await api
      .get(`/api/v1/departments/${id}/schedule?from=2026-12-18`)
      .set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), [
      'departmentId',
      'departmentName',
      'from',
      'rows',
      'shift',
      'to',
    ]);
    assert.equal(res.body.from, '2026-12-18');
    assert.equal(res.body.to, '2026-12-24');
    assert.equal(res.body.shift.startTime.length, 5);

    const row = res.body.rows.find((entry) => entry.id === person.id);
    assert.ok(row);
    // 2026-12-19 is a Saturday: the default week is Sunday–Friday.
    assert.deepEqual(
      row.days.map((day) => day.status),
      ['scheduled', 'off', 'leave', 'leave', 'scheduled', 'scheduled', 'scheduled'],
    );
    assert.deepEqual(
      row.days.map((day) => day.date),
      ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
    );
    assert.ok(res.body.rows.every((entry) => entry.days.length === 7));

    const staff = await api
      .get(`/api/v1/departments/${id}/schedule`)
      .set(auth(await tokenFor(STAFF)));
    assert.equal(staff.status, 403);

    const bad = await api
      .get(`/api/v1/departments/${id}/schedule?from=next-week`)
      .set(auth(token));
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'invalid_date');
  } finally {
    await prisma.leaveRequest.delete({ where: { id: created.id } });
  }
});
