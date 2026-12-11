// @ts-check

/**
 * Correction request checks — `POST /attendance/corrections` creates a request
 * in review and answers with its id and status, as the spec describes. The
 * finally block removes the row the test created.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { nepalToday } = await import('../src/common/time.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const proposed = { clockIn: '09:05', clockOut: '17:35' };

test('a correction request answers with the id and status the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const today = nepalToday();
  let correctionId = null;

  try {
    const res = await api('post', '/api/v1/attendance/corrections')
      .set(auth(token))
      .send({ date: today, original: null, proposed, reason: 'Forgot the evening punch' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['id', 'status']);
    assert.ok(typeof res.body.id === 'string' && res.body.id.length > 0);
    assert.equal(res.body.status, 'in_review');
    correctionId = res.body.id;

    const row = await prisma.attendanceCorrection.findUnique({ where: { id: correctionId } });
    assert.ok(row, 'the row is stored');
    assert.equal(row.date, today);
    assert.equal(row.reason, 'Forgot the evening punch');
    assert.deepEqual(row.payload, { original: null, proposed });
  } finally {
    if (correctionId) {
      await prisma.attendanceCorrection.deleteMany({ where: { id: correctionId } });
    }
  }
});

test('a correction request is rejected with 422 when it is incomplete', async () => {
  const token = await tokenFor('priya@swams.com');

  const missingProposed = await api('post', '/api/v1/attendance/corrections')
    .set(auth(token))
    .send({ reason: 'Forgot the evening punch' });
  assert.equal(missingProposed.status, 422);
  assert.equal(missingProposed.body.code, 'validation_failed');

  const shortReason = await api('post', '/api/v1/attendance/corrections')
    .set(auth(token))
    .send({ proposed, reason: 'oops' });
  assert.equal(shortReason.status, 422);
  assert.equal(shortReason.body.code, 'reason_required');
});
