// @ts-check

/**
 * Correction decision checks — `POST /attendance/corrections/:id/decision`
 * answers with the updated record, as the spec describes. The request uses an
 * old date with no session, so an approval changes no attendance data. The
 * finally block removes the rows the test created.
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

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const DATE = '2026-01-15';
const proposed = { clockIn: '09:05', clockOut: '17:35' };
const created = [];

async function makeRequest(token) {
  const res = await api('post', '/api/v1/attendance/corrections')
    .set(auth(token))
    .send({ date: DATE, proposed, reason: 'Forgot the morning punch' });
  assert.equal(res.status, 200);
  created.push(res.body.id);
  return res.body.id;
}

test('a decision answers with the updated record the spec describes', async () => {
  const staffToken = await tokenFor('priya@swams.com');
  const hrToken = await tokenFor('sarah@swams.com');
  const id = await makeRequest(staffToken);

  try {
    const res = await api('post', `/api/v1/attendance/corrections/${id}/decision`)
      .set(auth(hrToken))
      .send({ decision: 'approve', note: 'Fixed the times' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);

    const record = res.body.record;
    assert.deepEqual(Object.keys(record).sort(), [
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
    assert.equal(record.id, id);
    assert.equal(record.date, DATE);
    assert.equal(record.status, 'approved');
    assert.equal(record.note, 'Fixed the times');
    assert.deepEqual(record.proposed, proposed);
    assert.equal(typeof record.requester, 'string');
    assert.ok(!Number.isNaN(Date.parse(record.createdAt)));
  } finally {
    await prisma.attendanceCorrection.deleteMany({ where: { id: { in: created } } });
  }
});

test('a rejection needs a note, and a missing request is a 404', async () => {
  const staffToken = await tokenFor('priya@swams.com');
  const hrToken = await tokenFor('sarah@swams.com');
  const id = await makeRequest(staffToken);

  try {
    const noNote = await api('post', `/api/v1/attendance/corrections/${id}/decision`)
      .set(auth(hrToken))
      .send({ decision: 'reject' });
    assert.equal(noNote.status, 422);
    assert.equal(noNote.body.code, 'note_required');

    const missing = await api('post', '/api/v1/attendance/corrections/nope/decision')
      .set(auth(hrToken))
      .send({ decision: 'approve' });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.code, 'not_found');
  } finally {
    await prisma.attendanceCorrection.deleteMany({ where: { id: { in: created } } });
  }
});
