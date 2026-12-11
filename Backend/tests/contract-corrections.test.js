// @ts-check

/**
 * Corrections queue checks — the `/attendance/corrections` row and page fields
 * the spec describes. A staff request creates the row; HR reads the queue; the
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
const iso = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

test('the corrections queue has the row and page fields the spec describes', async () => {
  const staffToken = await tokenFor('priya@swams.com');
  const hrToken = await tokenFor('sarah@swams.com');
  const today = nepalToday();
  let correctionId = null;

  try {
    const created = await api('post', '/api/v1/attendance/corrections')
      .set(auth(staffToken))
      .send({
        date: today,
        proposed: { clockIn: '09:05', clockOut: '17:35' },
        reason: 'Missed the morning punch',
      });
    assert.equal(created.status, 200);
    correctionId = created.body.id;

    const res = await api('get', '/api/v1/attendance/corrections?status=all').set(auth(hrToken));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['hasMore', 'page', 'rows']);
    assert.equal(res.body.page, 1);
    assert.equal(res.body.hasMore, false);

    const row = res.body.rows.find((entry) => entry.id === correctionId);
    assert.ok(row, 'the new request is in the queue');
    assert.deepEqual(Object.keys(row).sort(), [
      'createdAt',
      'date',
      'id',
      'note',
      'original',
      'proposed',
      'reason',
      'requester',
      'status',
    ]);
    assert.equal(row.date, today);
    assert.equal(typeof row.requester, 'string');
    assert.equal(row.original, null);
    assert.deepEqual(row.proposed, { clockIn: '09:05', clockOut: '17:35' });
    assert.equal(row.reason, 'Missed the morning punch');
    assert.equal(row.status, 'in_review');
    assert.equal(row.note, null);
    assert.ok(iso(row.createdAt), 'createdAt is an ISO date-time');

    const mine = await api('get', '/api/v1/attendance/corrections?status=mine').set(
      auth(staffToken),
    );
    assert.equal(mine.status, 200);
    assert.ok(mine.body.rows.some((entry) => entry.id === correctionId));
  } finally {
    if (correctionId) {
      await prisma.attendanceCorrection.deleteMany({ where: { id: correctionId } });
    }
  }
});
