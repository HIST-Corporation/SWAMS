// @ts-check

/**
 * Leave request checks — `POST /leave/requests` answers 201 with the pending
 * row, as the spec describes, and moves the pending balance by the same days.
 * The finally block removes the row and puts the balance back.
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
const TYPE = 'annual';
const START = '2027-03-01';
const END = '2027-03-03';

test('a leave request answers 201 with the pending row the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const user = await prisma.user.findFirst({
    where: { email: 'priya@swams.com' },
    select: { id: true, orgId: true },
  });
  assert.ok(user);
  const key = { orgId_userId_typeKey: { orgId: user.orgId, userId: user.id, typeKey: TYPE } };
  const before = await prisma.leaveBalance.findUnique({ where: key });
  let requestId = null;

  try {
    const res = await api('post', '/api/v1/leave/requests')
      .set(auth(token))
      .send({ type: TYPE, start: START, end: END, note: 'Family trip' });
    assert.equal(res.status, 201);
    assert.deepEqual(Object.keys(res.body).sort(), [
      'days',
      'end',
      'id',
      'note',
      'start',
      'status',
      'submittedAt',
      'type',
    ]);
    assert.equal(typeof res.body.id, 'string');
    assert.equal(res.body.type, TYPE);
    assert.equal(res.body.start, START);
    assert.equal(res.body.end, END);
    assert.equal(res.body.days, 3, 'the day count comes from the dates');
    assert.equal(res.body.status, 'pending');
    assert.equal(res.body.note, 'Family trip');
    assert.ok(date(res.body.submittedAt), res.body.submittedAt);
    requestId = res.body.id;

    const after = await prisma.leaveBalance.findUnique({ where: key });
    assert.equal(after.pending, (before?.pending ?? 0) + 3, 'pending days move with the request');
  } finally {
    if (requestId) await prisma.leaveRequest.deleteMany({ where: { id: requestId } });
    if (before) {
      await prisma.leaveBalance.update({ where: key, data: { pending: before.pending } });
    } else {
      await prisma.leaveBalance.deleteMany({ where: { orgId: user.orgId, userId: user.id, typeKey: TYPE } });
    }
  }
});

test('a leave request rejects a reversed range and a missing type', async () => {
  const token = await tokenFor('priya@swams.com');

  const reversed = await api('post', '/api/v1/leave/requests')
    .set(auth(token))
    .send({ type: TYPE, start: END, end: START });
  assert.equal(reversed.status, 422);
  assert.equal(reversed.body.code, 'invalid_range');

  const noType = await api('post', '/api/v1/leave/requests')
    .set(auth(token))
    .send({ start: START, end: END });
  assert.equal(noType.status, 422);
  assert.equal(noType.body.code, 'validation_failed');
});
