// @ts-check

/**
 * Today checks — the `/attendance/today` shape the spec describes, including an
 * open session: the signed-in user's own card, their site and the schedule.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { nepalToday } = await import('../src/common/time.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);
const STAFF = 'priya@swams.com';

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const iso = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

test('an open session has the fields the spec describes', async () => {
  const token = await tokenFor(STAFF);
  const user = await prisma.user.findFirst({ where: { email: STAFF }, select: { id: true } });
  assert.ok(user, 'seeded staff user');

  const keys = [randomUUID(), randomUUID()];
  const before = await prisma.attendanceSession.findFirst({
    where: { userId: user.id },
    orderBy: { date: 'desc' },
    select: { id: true, date: true },
  });
  const today = nepalToday();
  const hadToday = before?.date === today;

  try {
    const closed = await api('get', '/api/v1/attendance/today').set(auth(token));
    assert.equal(closed.status, 200);
    assert.equal(closed.body.session, null, 'no open session before the punch');
    assert.ok('site' in closed.body && 'schedule' in closed.body);
    assert.deepEqual(Object.keys(closed.body.schedule).sort(), [
      'end',
      'expectedMinutes',
      'shift',
      'start',
    ]);
    assert.equal(typeof closed.body.schedule.expectedMinutes, 'number');
    for (const key of ['shift', 'start', 'end']) {
      assert.equal(typeof closed.body.schedule[key], 'string', `schedule.${key}`);
    }

    const punched = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'in', idempotencyKey: keys[0], clientTs: new Date().toISOString() });
    assert.equal(punched.status, 200);

    const open = await api('get', '/api/v1/attendance/today').set(auth(token));
    assert.equal(open.status, 200);
    const session = open.body.session;
    assert.deepEqual(Object.keys(session).sort(), ['id', 'lastPunch', 'site', 'startedAt']);
    assert.equal(typeof session.id, 'string');
    assert.ok(iso(session.startedAt), 'startedAt is an ISO date-time');
    assert.ok(session.site === null || typeof session.site === 'string');
    assert.deepEqual(Object.keys(session.lastPunch).sort(), ['at', 'id', 'kind']);
    assert.equal(typeof session.lastPunch.id, 'string');
    assert.equal(session.lastPunch.kind, 'in');
    assert.ok(iso(session.lastPunch.at), 'lastPunch.at is an ISO date-time');

    const clockedOut = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'out', idempotencyKey: keys[1], clientTs: new Date().toISOString() });
    assert.equal(clockedOut.status, 200);

    const after = await api('get', '/api/v1/attendance/today').set(auth(token));
    assert.equal(after.status, 200);
    assert.equal(after.body.session, null, 'no open session after clock-out');
  } finally {
    await prisma.punch.deleteMany({ where: { idempotencyKey: { in: keys } } });
    await prisma.idempotencyKey.deleteMany({ where: { key: { in: keys } } });
    // Delete by user and day, not by a captured id: an assertion can fail
    // before the id is read, and the next run must not find Priya clocked in.
    if (!hadToday) {
      await prisma.attendanceSession.deleteMany({ where: { userId: user.id, date: today } });
    }
  }
});
