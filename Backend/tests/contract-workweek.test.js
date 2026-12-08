// @ts-check

/**
 * Workweek checks — the setting the department roster reads to mark a day off.
 * Only `settings.manage` may write it, and the stored week is what the roster
 * follows, not the request's order.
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
  patch: (path) => request(app).patch(path),
  post: (path) => request(app).post(path),
};

const HR = 'sarah@swams.com';
const MANAGER = 'ramesh@swams.com';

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

test('the workweek is readable by a manager and writable only with settings.manage', async () => {
  const week = await api.get('/api/v1/attendance/workweek').set(auth(await tokenFor(MANAGER)));
  assert.equal(week.status, 200);
  assert.ok(Array.isArray(week.body.workdays));
  assert.ok(week.body.workdays.includes('mon'));

  const refused = await api
    .patch('/api/v1/attendance/workweek')
    .set(auth(await tokenFor(MANAGER)))
    .send({ workdays: ['mon', 'tue'] });
  assert.equal(refused.status, 403);
});

test('a saved week is stored in week order and the roster follows it', async () => {
  const token = await tokenFor(HR);
  const org = await prisma.org.findFirst({ select: { id: true } });
  const before = await prisma.shift.findFirst({ where: { orgId: org.id }, select: { id: true, workdays: true } });

  try {
    const empty = await api
      .patch('/api/v1/attendance/workweek')
      .set(auth(token))
      .send({ workdays: [] });
    assert.equal(empty.status, 422);

    const unknown = await api
      .patch('/api/v1/attendance/workweek')
      .set(auth(token))
      .send({ workdays: ['mon', 'funday'] });
    assert.equal(unknown.status, 422);

    // Requested out of order and twice over: the server stores one canonical week.
    const saved = await api
      .patch('/api/v1/attendance/workweek')
      .set(auth(token))
      .send({ workdays: ['fri', 'mon', 'fri'] });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.workdays, ['mon', 'fri']);

    const stored = await prisma.shift.findFirst({ where: { orgId: org.id }, select: { workdays: true } });
    assert.equal(stored.workdays, 'mon,fri');

    const department = await prisma.department.findFirst({
      where: { name: 'Engineering' },
      select: { id: true },
    });
    const roster = await api
      .get(`/api/v1/departments/${department.id}/schedule?from=2026-12-18`)
      .set(auth(token));
    assert.equal(roster.status, 200);
    // Fri 18 … Thu 24 with a Monday/Friday week: only those two days work.
    assert.deepEqual(
      roster.body.rows[0].days.map((day) => day.status),
      ['scheduled', 'off', 'off', 'scheduled', 'off', 'off', 'off'],
    );
  } finally {
    await prisma.shift.update({
      where: { id: before.id },
      data: { workdays: before.workdays },
    });
  }
});
