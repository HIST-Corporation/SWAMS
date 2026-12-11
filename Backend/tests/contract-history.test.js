// @ts-check

/**
 * History checks — the `/attendance/history` row and page fields the spec
 * describes. A punch-in and punch-out create the row the test reads; the
 * finally block removes both punches, their keys and the session.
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
// A different account from the today test, so both can punch in one suite run.
const STAFF = 'anita@swams.com';

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const hhmm = (value) => typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);

test('a punched day has the row and page fields the spec describes', async () => {
  const token = await tokenFor(STAFF);
  const user = await prisma.user.findFirst({ where: { email: STAFF }, select: { id: true } });
  assert.ok(user, 'seeded staff user');

  const keys = [randomUUID(), randomUUID()];
  const today = nepalToday();
  const before = await prisma.attendanceSession.findFirst({
    where: { userId: user.id },
    orderBy: { date: 'desc' },
    select: { date: true },
  });
  const hadToday = before?.date === today;

  try {
    const punchIn = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'in', idempotencyKey: keys[0], clientTs: new Date().toISOString() });
    assert.equal(punchIn.status, 200);

    const punchOut = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'out', idempotencyKey: keys[1], clientTs: new Date().toISOString() });
    assert.equal(punchOut.status, 200);

    const res = await api('get', '/api/v1/attendance/history?page=1&perPage=3').set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['hasMore', 'page', 'perPage', 'rows']);
    assert.equal(res.body.page, 1);
    assert.equal(res.body.perPage, 3);
    assert.equal(typeof res.body.hasMore, 'boolean');

    const row = res.body.rows.find((entry) => entry.date === today);
    assert.ok(row, 'the punched day is in the newest page');
    assert.deepEqual(Object.keys(row).sort(), [
      'clockIn',
      'clockOut',
      'correction',
      'date',
      'exception',
      'id',
      'status',
      'workedMinutes',
    ]);
    assert.equal(typeof row.id, 'string');
    assert.equal(row.date, today);
    assert.ok(hhmm(row.clockIn), 'clockIn is HH:MM');
    assert.ok(hhmm(row.clockOut), 'clockOut is HH:MM');
    assert.ok(Number.isInteger(row.workedMinutes), 'workedMinutes is an integer');
    assert.equal(typeof row.status, 'string');
    assert.ok(row.exception === null || typeof row.exception === 'string');
    assert.equal(row.correction, null);
  } finally {
    await prisma.punch.deleteMany({ where: { idempotencyKey: { in: keys } } });
    await prisma.idempotencyKey.deleteMany({ where: { key: { in: keys } } });
    if (!hadToday) {
      await prisma.attendanceSession.deleteMany({ where: { userId: user.id, date: today } });
    }
  }
});
