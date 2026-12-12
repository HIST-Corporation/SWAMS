// @ts-check

/**
 * Manager dashboard checks — `GET /dashboard/manager` returns department
 * counters, the approvals in view and risks, as the spec describes. The test
 * only reads.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

test('the manager dashboard has the fields the spec describes', async () => {
  const token = await tokenFor('ramesh@swams.com');

  const res = await api('get', '/api/v1/dashboard/manager').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['approvals', 'asOf', 'department', 'risks', 'scope']);
  assert.ok(date(res.body.asOf), res.body.asOf);
  assert.equal(res.body.scope, 'department');

  const dept = res.body.department;
  assert.deepEqual(Object.keys(dept).sort(), ['absent', 'headcount', 'id', 'late', 'onLeave', 'present', 'rate']);
  assert.equal(typeof dept.id, 'string');
  for (const key of ['absent', 'headcount', 'late', 'onLeave', 'present']) {
    assert.ok(Number.isInteger(dept[key]) && dept[key] >= 0, `${key} is a count`);
  }
  assert.equal(typeof dept.rate, 'number');
  assert.equal(dept.absent, Math.max(0, dept.headcount - dept.present - dept.late - dept.onLeave));

  assert.deepEqual(Object.keys(res.body.approvals).sort(), ['pendingCorrections', 'pendingLeave']);
  for (const item of [...res.body.approvals.pendingLeave, ...res.body.approvals.pendingCorrections]) {
    assert.deepEqual(Object.keys(item).sort(), ['createdAt', 'id', 'requester']);
    assert.equal(typeof item.id, 'string');
    assert.ok(!Number.isNaN(Date.parse(item.createdAt)));
    assert.deepEqual(Object.keys(item.requester).sort(), ['id', 'initials', 'name']);
  }

  assert.ok(Array.isArray(res.body.risks));
});

test('the manager dashboard stays closed to staff', async () => {
  const token = await tokenFor('priya@swams.com');

  const denied = await api('get', '/api/v1/dashboard/manager').set(auth(token));
  assert.equal(denied.status, 403);

  const anonymous = await api('get', '/api/v1/dashboard/manager');
  assert.equal(anonymous.status, 401);
});
