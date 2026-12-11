// @ts-check

/**
 * Punch checks — `POST /attendance/punch` answers with a record and review
 * flags, dedupes a repeated key, and refuses a second clock-in, as the spec
 * describes. The finally block removes the punches, keys and session.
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
const STAFF = 'ramesh@swams.com';

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const iso = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

test('a punch has the record and review fields the spec describes', async () => {
  const token = await tokenFor(STAFF);
  const user = await prisma.user.findFirst({ where: { email: STAFF }, select: { id: true } });
  assert.ok(user, 'seeded user');

  const keys = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const today = nepalToday();
  const hadToday = Boolean(
    await prisma.attendanceSession.findFirst({ where: { userId: user.id, date: today } }),
  );

  try {
    const punchIn = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'in', idempotencyKey: keys[0] });
    assert.equal(punchIn.status, 200);
    assert.deepEqual(Object.keys(punchIn.body).sort(), ['needsReview', 'reason', 'record']);
    assert.deepEqual(Object.keys(punchIn.body.record).sort(), [
      'at',
      'clientTs',
      'distanceM',
      'id',
      'kind',
      'needsReview',
      'reason',
      'site',
    ]);
    assert.equal(typeof punchIn.body.record.id, 'string');
    assert.equal(punchIn.body.record.kind, 'in');
    assert.ok(iso(punchIn.body.record.at), 'at is an ISO date-time');
    assert.equal(punchIn.body.record.clientTs, null);
    assert.equal(punchIn.body.record.site, null, 'no location means no site');
    assert.equal(punchIn.body.record.distanceM, null);
    assert.equal(typeof punchIn.body.record.needsReview, 'boolean');
    assert.ok(punchIn.body.record.reason === null || typeof punchIn.body.record.reason === 'string');
    assert.equal(typeof punchIn.body.needsReview, 'boolean');
    assert.equal(punchIn.body.needsReview, punchIn.body.record.needsReview);
    assert.ok(punchIn.body.reason === null || typeof punchIn.body.reason === 'string');

    const replay = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'in', idempotencyKey: keys[0] });
    assert.equal(replay.status, 200);
    assert.equal(replay.headers['x-idempotent-replayed'], 'true');
    assert.deepEqual(Object.keys(replay.body).sort(), ['needsReview', 'reason', 'record']);
    assert.equal(replay.body.record.id, punchIn.body.record.id);

    const again = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'in', idempotencyKey: keys[1] });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'conflict');

    const punchOut = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'out', idempotencyKey: keys[2] });
    assert.equal(punchOut.status, 200);
    assert.equal(punchOut.body.record.kind, 'out');
    assert.ok(iso(punchOut.body.record.at));

    const bad = await api('post', '/api/v1/attendance/punch')
      .set(auth(token))
      .send({ kind: 'sideways', idempotencyKey: keys[3] });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'validation_failed');
  } finally {
    await prisma.punch.deleteMany({ where: { idempotencyKey: { in: keys } } });
    await prisma.idempotencyKey.deleteMany({ where: { key: { in: keys } } });
    if (!hadToday) {
      await prisma.attendanceSession.deleteMany({ where: { userId: user.id, date: today } });
    }
  }
});
