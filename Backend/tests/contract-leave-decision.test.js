// @ts-check

/**
 * Leave decision checks — `POST /leave/requests/:id/decision` answers with the
 * updated record and moves the balance, as the spec describes. The finally
 * block removes the request and puts the balance back.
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
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const TYPE = 'sick';

async function makeRequest(token) {
  const res = await api('post', '/api/v1/leave/requests')
    .set(auth(token))
    .send({ type: TYPE, start: '2027-04-05', end: '2027-04-06', note: 'Clinic visit' });
  assert.equal(res.status, 201);
  return res.body.id;
}

test('a leave decision answers with the updated record the spec describes', async () => {
  const staffToken = await tokenFor('priya@swams.com');
  const hrToken = await tokenFor('sarah@swams.com');
  const staff = await prisma.user.findFirst({
    where: { email: 'priya@swams.com' },
    select: { id: true, orgId: true },
  });
  const hr = await prisma.user.findFirst({ where: { email: 'sarah@swams.com' }, select: { id: true } });
  assert.ok(staff && hr);
  const key = { orgId_userId_typeKey: { orgId: staff.orgId, userId: staff.id, typeKey: TYPE } };
  const before = await prisma.leaveBalance.findUnique({ where: key });
  let requestId = null;

  try {
    requestId = await makeRequest(staffToken);

    const res = await api('post', `/api/v1/leave/requests/${requestId}/decision`)
      .set(auth(hrToken))
      .send({ decision: 'approve' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);

    const record = res.body.record;
    assert.deepEqual(Object.keys(record).sort(), [
      'days',
      'decidedBy',
      'end',
      'id',
      'note',
      'start',
      'status',
      'submittedAt',
      'type',
    ]);
    assert.equal(record.id, requestId);
    assert.equal(record.type, TYPE);
    assert.equal(record.days, 2);
    assert.equal(record.status, 'approved');
    assert.equal(record.decidedBy, hr.id);
    assert.equal(record.note, 'Clinic visit');
    assert.ok(date(record.start) && date(record.end) && date(record.submittedAt));
    assert.equal(record.employee, undefined, 'a decision has no employee lens');

    const after = await prisma.leaveBalance.findUnique({ where: key });
    assert.equal(after.pending, before?.pending ?? 0, 'pending returns to where it started');
    assert.equal(after.used, (before?.used ?? 0) + 2);

    const again = await api('post', `/api/v1/leave/requests/${requestId}/decision`)
      .set(auth(hrToken))
      .send({ decision: 'reject' });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'conflict');

    const missing = await api('post', '/api/v1/leave/requests/nope/decision')
      .set(auth(hrToken))
      .send({ decision: 'approve' });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.code, 'not_found');
  } finally {
    if (requestId) await prisma.leaveRequest.deleteMany({ where: { id: requestId } });
    if (before) {
      await prisma.leaveBalance.update({
        where: key,
        data: { pending: before.pending, used: before.used },
      });
    } else {
      await prisma.leaveBalance.deleteMany({
        where: { orgId: staff.orgId, userId: staff.id, typeKey: TYPE },
      });
    }
  }
});
